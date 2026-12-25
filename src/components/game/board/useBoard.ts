'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { attackTargets, canPlay, costOf, handReactionOps, other, pendingView } from '@pplale/game-core';
import type { BoardEdit, Command, DeckKind, EditZone, GameState, Side } from '@pplale/game-core';
import type { ZoneKind } from '../BoardPieces';
import type { RefObject } from 'react';
import { useRouter } from 'next/navigation';
import { gameCatalog } from '@/lib/game/catalog';
import { useMyProfile } from '../social/useMyProfile';
import { learningConsent, reportMatch } from '@/lib/game/cpuServer';
import { HOME_PATH, puzzleListHref } from '@/lib/game/sessionStore';
import { useBoardAnimations } from './useBoardAnimations';
import { useCardDrag } from './useCardDrag';
import type { DragSource } from './useCardDrag';
import { useAssessment, useAssessmentSetting } from './useAssessment';
import { useCpuPlayer } from './useCpuPlayer';
import { cpuSidesOf, sideLabel } from './useGameSession';
import type { BoardSession } from './useGameSession';
import { useOpeningDice } from './useOpeningDice';
import { useCardChoice } from './useCardChoice';
import { useDrawInput } from './useDrawInput';
import { enterLandscape } from '../stage/stageSpace';

export type Panel =
  | { type: 'endMatch' } | { type: 'menu' } | { type: 'deck' } | { type: 'counts' } | { type: 'logs' } | { type: 'analysis' }
  | { type: 'inspect'; uid: string } | { type: 'skills'; side: Side } | { type: 'zone'; side: Side; kind: 'nap' | 'exile' | 'yojo' | 'sweet' }
  // 盤面エディタ (edit mode)
  | { type: 'editUnit'; uid: string } | { type: 'editHand'; uid: string } | { type: 'editPile'; side: Side; kind: ZoneKind }
  | { type: 'editPlayer'; side: Side } | { type: 'editMenu' } | { type: 'play' }
  | null;
/** Where a card chosen in the card picker goes (edit mode). */
export type Picking = { side: Side; zone: EditZone | 'played'; slot?: number };

const typeOf = (game: GameState, uid: string) => gameCatalog[game.cards[uid].cardId].type;
// A replay moves quickly through the opening and leaves time to follow each turn.
const REPLAY_DELAY = 500;
const REPLAY_OPENING_DELAY = 150;
const isDrawCommand = (game: GameState, command: Command) => command.type === 'openingDraw'
  || command.type === 'choose' && game.pending?.task.op === 'draw' && (command.option === 'yojo' || command.option === 'sweet');

/**
 * Everything the board UI needs: the match, who may act, what is targetable, and the handlers
 * for each kind of tap / drag. Components read it through BoardContext and stay presentational.
 */
export function useBoard(container: RefObject<HTMLDivElement | null>, session: BoardSession) {
  const [panel, setPanel] = useState<Panel>(null);
  const [picking, setPicking] = useState<Picking | null>(null);
  const router = useRouter();
  /** Set in a room: the seat this browser plays, and the changes arriving from the server. */
  const { remote, puzzle } = session;
  const puzzleFinished = !!puzzle && puzzle.status !== 'playing';
  const { game: actual, mode, levels, ready, error, saveError, canUndo, send, undo: undoCommand, replaying, replayNext, setup, canRematch, canReplay, position, editing, edit: editSession } = session;
  const profile = useMyProfile(!remote && mode !== 'watch');
  /** Public profile only. Loading/missing profiles must never fall back to a Google account name. */
  const localNames = useMemo<[string, string]>(() => [mode !== 'watch' && profile?.displayName || sideLabel(mode, 0), sideLabel(mode, 1)], [mode, profile]);
  const names = remote?.names ?? localNames;
  const portraits = remote?.portraits ?? [
    { card: profile?.iconCardId ?? actual.players[0].playable, cpu: mode === 'watch' },
    { card: actual.players[1].playable, cpu: mode === 'watch' || mode === 'cpu' },
  ];
  /** Each side's sleeve (the backs of its cards): from the room, or the decks of a match set up here. */
  const sleeves = useMemo<[string | undefined, string | undefined]>(() => remote?.sleeves ?? [setup?.decks[0]?.sleeve, setup?.decks[1]?.sleeve], [remote?.sleeves, setup]);
  const home: Side = remote?.seat ?? (mode === 'watch' ? 1 : 0);
  const [view, setView] = useState<Side>(home);
  const [selected, setSelected] = useState<string | null>(null);
  const [attacker, setAttacker] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  /** Opening cards marked to be given back in the mulligan. */
  const [exchanges, setExchanges] = useState<string[]>([]);
  /** The saved match is still loading; nothing may act yet. */
  const loading = !ready;
  // Nobody controls a replay: both sides are driven, like watching two CPUs. A recorded room match arrives like a room's.
  const cpuSides = useMemo<Side[]>(() => replaying && !remote ? [0, 1] : editing ? [] : cpuSidesOf(mode), [mode, replaying, editing, remote]);
  const watching = !!remote?.watching;
  /** This screen acts for the side (nobody does while watching two CPUs; in a room only the own seat). */
  const seat = remote?.seat;
  const canControl = useCallback((side: Side) => seat === undefined ? !cpuSides.includes(side) : !watching && side === seat, [cpuSides, seat, watching]);
  // While the other player decides whether to answer from their hand, the table stays as it was
  // before: what the command already changed (an attacker that has acted, the next turn begun) would
  // tell that they hold such a card. Once they answer with one, it is no secret. See 偽ラグ in useBoardAnimations.
  const task = actual.pending?.task;
  const deciding = !!task && handReactionOps.includes(task.op) && !(task.op === 'playResponse' ? task.subject : task.ids?.length) && !canControl(task.actor)
    && mode !== 'watch' && !watching && !replaying;
  const [before, setBefore] = useState(actual);
  if (!deciding && before !== actual) setBefore(actual);
  const game = deciding ? before : actual;
  const animations = useBoardAnimations({ game: actual, shown: game, view, mode, cpuSides, replaying, container, spectating: watching ? names : undefined });
  const { run: animate, skipNext: skipAnimation, flights, strike, busy: animating, drawBlocked } = animations;
  // The request travels while the presentation runs. Only the presentation gates accepting its view.
  const [presentingOwn, setPresentingOwn] = useState(false);
  const [intent, setIntent] = useState<Command | null>(null);
  const [intentRevision, setIntentRevision] = useState<number | null>(null);
  const roomInputLocked = useRef(false);
  const drawInput = useDrawInput();
  const { reset: resetDrawInput } = drawInput;

  /** Sends a command (with its animation). Clears the local selection of the acting side. */
  const act = useCallback((command: Command) => {
    if (remote && (remote.watching || remote.sending || roomInputLocked.current || remote.waiting && actual.phase === 'playing')) return;
    const inputAt = performance.now();
    if (remote) roomInputLocked.current = true;
    if (command.actor === view) {
      setSelected(null);
      setAttacker(null);
      setExchanges([]);
    }
    if (remote) {
      setIntentRevision(actual.revision);
      setIntent(command);
      setPresentingOwn(true);
      animate(command, () => setPresentingOwn(false));
      send(command,inputAt);
    } else animate(command, () => send(command));
  }, [view, animate, send, remote, actual.phase, actual.revision]);

  // 仮置きは自分にだけ見せる。PP・効果・攻撃可否はサーバーの確定状態から変えない。
  const submitted = intent?.type === 'play' && intent.actor === view ? intent : null;
  const submittedCard = submitted && game.cards[submitted.uid];
  const slot = submitted?.slot ?? Array.from({ length: 7 }, (_, index) => index).find(index => !game.players[view].field.some(uid => game.cards[uid].slot === index));
  const pendingPlay = remote && game.revision === intentRevision && !error && submitted && submittedCard && gameCatalog[submittedCard.cardId]?.type === 'yojo'
    && game.players[view].hand.includes(submitted.uid) && slot !== undefined
    ? { uid: submitted.uid, cardId: submittedCard.cardId, side: view, slot } : null;
  const previewing = !!pendingPlay || !!animations.lift;
  const presented = remote?.presented, presentation = remote?.presentation;
  useLayoutEffect(() => {
    if (!presented || watching) return;
    const waiting = presentingOwn || deciding;
    presentation?.({ preview: false, waiting });
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => {
      presentation?.({ preview: previewing, waiting });
      presented(game.revision);
    }); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  },[presented,presentation,game.revision,watching,previewing,presentingOwn,deciding]);

  const dice = useOpeningDice({ game: actual, act, paused: loading, cpuSides, cpuRolls: ready && !loading && !paused && !animating, remote: !!remote });
  const { busy: rollingDice } = dice;
  const moving = animating || rollingDice || !!remote?.waiting || presentingOwn;
  const busy = moving || deciding;
  // Opening draws are independent: the other side's flights must not retain our submission lock.
  useLayoutEffect(() => {
    if (!presentingOwn && !remote?.waiting) roomInputLocked.current = false;
  }, [presentingOwn, remote?.waiting]);
  const modelUsed = useCpuPlayer({
    enabled: ready && !replaying && !puzzleFinished && cpuSides.length > 0 && !loading && !paused, sides: cpuSides, levels, game: actual, act, flights,
    busy: { any: moving, blocking: rollingDice || drawBlocked || !!remote?.waiting || presentingOwn },
  });
  // A finished match against さいきょう goes to the CPU server once, if this browser agreed to it.
  // The course of the match (形勢), judged with what side 0 can know.
  const [showAssessment, setShowAssessment] = useAssessmentSetting();
  const assessable = !editing && (remote ? !!remote.assessment?.length : mode === 'cpu' || mode === 'watch' || mode === 'hotseat');
  const { initial, commands } = session;
  const localAssessment = useAssessment({ enabled: !remote && assessable && showAssessment && ready, initial, current: actual, commands, viewer: 0 });
  const assessment = showAssessment ? remote?.assessment ?? localAssessment : [];
  const { record, markReported } = session;
  useEffect(() => {
    if (mode !== 'cpu' || levels[1] !== 'master' || typeof game.winner !== 'number') return;
    if (!record || record.reported || !learningConsent.given()) return;
    reportMatch({ decisiveOpeningDice: game.decisiveOpeningDice, seed: record.seed, decks: record.decks, commands: record.commands, model: modelUsed.current ?? 'unknown' });
    markReported();
  }, [mode, levels, game.winner, game.decisiveOpeningDice, record, markReported, modelUsed]);

  // ── Replay ──
  const { stopReplay: endReplay } = session;
  // Feeds the recorded commands one at a time. The dice hook throws the dice itself (same result).
  useEffect(() => {
    if (!replaying || remote || paused || busy) return;
    if (!replayNext || error) {
      // The recorded match is over (or no longer applies): back to its result without animating the jump.
      skipAnimation();
      return endReplay();
    }
    if (replayNext.type === 'roll') return;
    const timer = setTimeout(() => act(replayNext), game.phase === 'playing' ? REPLAY_DELAY : REPLAY_OPENING_DELAY);
    return () => clearTimeout(timer);
  }, [replaying, remote, paused, busy, replayNext, error, endReplay, skipAnimation, act, game.phase]);

  // ── Room ──
  // Shows the changes the server sends, one at a time: the answer to this seat's own command goes
  // straight onto the table (its animation already ran), the other side's is announced first
  // (for a spectator, either side's).
  const next = remote?.next, accept = remote?.accept;
  const handling = useRef<string | null>(null);
  const { reset: resetAnimations } = animations, { reset: resetDice, show: showDie } = dice;
  useEffect(() => {
    if (!next || !accept || seat === undefined || handling.current === next.key || replaying && paused) return;
    const { key, command, cardId, fresh, game: after } = next;
    if (fresh) {
      handling.current = key;
      resetAnimations();
      resetDice();
      resetDrawInput();
      setPresentingOwn(false);
      setIntent(null);
      roomInputLocked.current = false;
      setSelected(null);
      setAttacker(null);
      setExchanges([]);
      setPanel(null);
      return accept();
    }
    if (command?.type === 'roll') {
      if (rollingDice) return;
      handling.current = key;
      return showDie(command.actor, after.dice?.rolls[command.actor] ?? 1, accept);
    }
    if (!command || !watching && command.actor === seat) {
      if (presentingOwn) return;
      handling.current = key;
      return accept();
    }
    const parallelDraw = isDrawCommand(actual, command);
    if (rollingDice || (parallelDraw ? drawBlocked : animating)) return;
    handling.current = key;
    // A hand reaction reveals its card in the resulting public zone, even if the previous hand was hidden.
    const shownCardId = cardId ?? (command.type === 'choose' ? after.cards[command.option]?.cardId : undefined);
    animate(command, accept, shownCardId);
  }, [next, accept, seat, watching, replaying, paused, animating, drawBlocked, rollingDice, animate, resetAnimations, resetDice, resetDrawInput, showDie, presentingOwn, actual]);

  // A replay moved to another position: what was being presented is dropped and the new position shown as it is.
  const timeline = session.timeline;
  const replayTarget = useRef<number | null>(null);
  const seekReplay = useCallback((at: number) => {
    if (!timeline || at === timeline.at) return;
    handling.current = null;
    resetAnimations();
    resetDice();
    skipAnimation();
    setSelected(null);
    setAttacker(null);
    setExchanges([]);
    timeline.seek(at);
  }, [timeline, resetAnimations, resetDice, skipAnimation]);

  // A replay opened at a move (replayFrom) goes there as soon as its positions are known.
  useEffect(() => {
    if (!timeline || replayTarget.current === null) return;
    const at = replayTarget.current;
    replayTarget.current = null;
    seekReplay(at);
    setPaused(true);
  }, [timeline, seekReplay]);

  const failed = remote?.failed;
  useEffect(() => {
    if (!failed) return;
    // Reset cancels queued presentation callbacks too; let an unaccepted server view run again.
    handling.current = null;
    resetAnimations();
    setPresentingOwn(false);
    setIntent(null);
    roomInputLocked.current = false;
  }, [failed, resetAnimations]);

  // Watching starts from CPU 2's seat, so CPU 1 is on top and CPU 2 at the bottom (on the table and the versus screen).
  useEffect(() => { if (mode === 'watch') setView(1); }, [mode]);
  // Same-device play follows whoever has to act.
  useEffect(() => {
    if (mode === 'hotseat' && !editing && (game.phase === 'playing' || game.phase === 'mulligan') && !busy) setView(game.pending?.task.actor ?? game.active);
  }, [mode, editing, game.phase, game.active, game.pending, busy]);
  // The board is edited from the near side's seat, whoever's turn it is set to be.
  useEffect(() => { if (editing) setView(0); }, [editing]);

  // ── Derived state ──
  const me = game.players[view];
  const pending = useMemo(() => pendingView(game), [game]);
  const ours = !!pending && canControl(pending.actor);
  const cardChoice = useCardChoice({ pending, revision: game.revision, enabled: ours && !editing && !replaying, busy, failed: remote?.failed ?? error, act });
  const playEnabled = !editing && !puzzleFinished && game.phase === 'playing' && canControl(view) && game.active === view && !game.pending && !busy && !loading && game.winner === null;
  // The other player only has to draw the sweet their points made them take (forced, nothing to decide):
  // the player whose turn it is may already pick up a unit and attack; the attack is sent once they have drawn.
  const forcedDrawTask = game.pending?.task;
  const waitingForcedDraw = !editing && !puzzleFinished && game.phase === 'playing' && game.winner === null && !loading && canControl(view) && game.active === view
    && forcedDrawTask?.op === 'draw' && forcedDrawTask.text === 'threshold' && forcedDrawTask.actor !== view && !canControl(forcedDrawTask.actor);
  // A unit may also be picked up while the last command is still being shown: its attack goes right after.
  const attackEnabled = !editing && !puzzleFinished && game.phase === 'playing' && game.winner === null && !loading && canControl(view) && game.active === view
    && (!game.pending || waitingForcedDraw);
  const [queuedAttack, setQueuedAttack] = useState<Extract<Command, { type: 'attack' }> | null>(null);
  // During that draw the engine accepts no attack, so the attacks are read as if the draw were done (it changes no unit).
  const attacks = useMemo(() => attackTargets(waitingForcedDraw ? { ...game, pending: null } : game, game.active, gameCatalog), [game, waitingForcedDraw]);
  const flying = (uid: string) => flights.some(f => f.uid === uid);
  const canStrike = useCallback((uid: string, target: string | 'leader') => game.active === view && !!attacks[uid]?.includes(target), [attacks, game.active, view]);
  const canAttackNow = (uid: string) => !!attacks[uid] && !queuedAttack;
  /** Attack, or (while the other player draws their forced sweet) attack as soon as they have drawn. */
  const attackOrQueue = (uid: string, target: string | 'leader') => {
    if (playEnabled) return act({ type: 'attack', actor: view, uid, target });
    if (!attackEnabled) return;
    setQueuedAttack({ type: 'attack', actor: view, uid, target });
    setAttacker(null);
  };
  const affordable = (uid: string) => playEnabled && costOf(game, uid, gameCatalog, view) <= me.pp && canPlay(game, view, uid, gameCatalog);
  /** The pending choice lets the player pick this option id. */
  const isOption = (id: string) => ours && !!pending && [...pending.units, ...pending.hand].includes(id);

  // ── Actions ──
  const choose = (option: string) => {
    if (!ours || !pending || busy || cardChoice.submitting) return;
    if (cardChoice.selection?.candidates.includes(option)) return cardChoice.toggle(option);
    cardChoice.cancel();
    act({ type: 'choose', actor: pending.actor, option });
  };
  const play = (uid: string, slot?: number) => act({ type: 'play', actor: view, uid, slot });
  /** One change of the board in edit mode, shown at once (no animation). */
  const editBoard = useCallback((change: BoardEdit) => {
    skipAnimation();
    editSession(change);
  }, [skipAnimation, editSession]);
  const adjust = (side: Side, resource: 'points' | 'ppBonus' | 'pp', delta: number) => {
    const p = game.players[side];
    if (editing) return editBoard({ type: 'player', side, [resource]: p[resource] + delta });
    act({ type: 'adjust', actor: side, resource, delta });
  };

  function deckReady(side: Side, kind: DeckKind) {
    if (remote?.waiting || presentingOwn || drawInput.waiting || drawBlocked || deciding || loading || rollingDice) return false;
    // Opening draws, and the redraws after giving cards back in the mulligan (once those have landed in the deck).
    const redraw = game.phase === 'mulligan' && !game.mulligan.confirmed[side] && !flights.some(f => f.toZone === 'yojo' || f.toZone === 'sweet');
    if (game.phase === 'opening' || redraw) return canControl(side) && game.openingRemaining[side] > 0;
    return ours && pending!.actor === side && pending!.decks.includes(kind);
  }
  function clickDeck(side: Side, kind: DeckKind) {
    if (editing) return setPanel({ type: 'editPile', side, kind });
    if (!deckReady(side, kind) || !drawInput.take()) return;
    if (game.phase === 'opening' || game.phase === 'mulligan') act({ type: 'openingDraw', actor: side, deck: kind });
    else act({ type: 'choose', actor: side, option: kind });
  }
  /** Tap on a field slot: pick an effect target, attack, place the selected unit, or inspect. */
  function clickSlot(side: Side, uid: string | undefined, slot: number) {
    if (editing) return uid ? setPanel({ type: 'editUnit', uid }) : setPicking({ side, zone: 'field', slot });
    if (uid && isOption(uid)) return choose(uid);
    if (attacker && side !== view && uid && canStrike(attacker, uid)) return attackOrQueue(attacker, uid);
    if (uid && side === view && uid === queuedAttack?.uid) return setQueuedAttack(null);
    if (selected && side === view && !uid && playEnabled && typeOf(game, selected) === 'yojo') return play(selected, slot);
    if (uid && side === view && attackEnabled && canAttackNow(uid)) {
      setAttacker(attacker === uid ? null : uid);
      setSelected(null);
      return;
    }
    if (!attacker && uid) setPanel({ type: 'inspect', uid });
  }
  /** Tap on a hand card: pick it for an effect, or select it to show its actions. */
  function clickHand(uid: string) {
    if (editing) return setPanel({ type: 'editHand', uid });
    if (isOption(uid)) return choose(uid);
    setSelected(selected === uid ? null : uid);
    setAttacker(null);
  }
  function attackLeader() {
    if (attacker && canStrike(attacker, 'leader')) attackOrQueue(attacker, 'leader');
  }

  const drag = useCardDrag({
    container,
    canPick: useCallback((uid: string, kind: DragSource) => {
      // Edit mode: units move between slots, hand units are put on the field.
      if (editing) return { canDrag: true };
      if (kind === 'field') return attackEnabled && !queuedAttack && attacks[uid] ? { canDrag: true } : null;
      if (busy) return null;
      return { canDrag: playEnabled && costOf(game, uid, gameCatalog, view) <= game.players[view].pp && canPlay(game, view, uid, gameCatalog) };
    }, [editing, busy, playEnabled, attackEnabled, queuedAttack, attacks, game, view]),
    onDragStart: useCallback((uid: string, kind: DragSource) => {
      // Edit mode only moves the card: nothing is selected to attack with or to play.
      if (editing) return;
      setAttacker(kind === 'field' ? uid : null);
      setSelected(kind === 'hand' ? uid : null);
    }, [editing]),
    // Drop a unit on an enemy / their sweets to attack; a hand card on an empty slot or the table to play.
    onDrop: useCallback((uid: string, kind: DragSource, target: Element | null) => {
      if (editing) {
        const slot = target?.closest<HTMLElement>('[data-slot]');
        if (!slot || slot.dataset.unit || slot.dataset.side !== String(view)) return;
        const at = Number(slot.dataset.slot);
        if (kind === 'field') return editBoard({ type: 'move', uid, slot: at });
        if (typeOf(game, uid) === 'yojo') editBoard({ type: 'toField', uid, slot: at });
        return;
      }
      if (kind === 'field') {
        const unit = target?.closest<HTMLElement>('[data-unit]')?.dataset.unit;
        const leader = target?.closest<HTMLElement>('[data-leader]')?.dataset.leader;
        const id = unit ?? (leader === String(other(view)) ? 'leader' : null);
        if (id && canStrike(uid, id)) attackOrQueue(uid, id);
        return;
      }
      const slot = target?.closest<HTMLElement>('[data-slot]');
      if (slot?.dataset.side === String(view) && !slot.dataset.unit && typeOf(game, uid) === 'yojo') act({ type: 'play', actor: view, uid, slot: Number(slot.dataset.slot) });
      else if (target?.closest('[data-table]') && typeOf(game, uid) === 'sweet') act({ type: 'play', actor: view, uid });
      // attackOrQueue: a plain function of this render (it reads the current waiting state).
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editing, editBoard, view, canStrike, act, game, playEnabled, attackEnabled]),
  });

  // The queued attack goes once the forced draw is done and nothing else is pending; dropped if no longer possible.
  useEffect(() => {
    if (!queuedAttack) return;
    if (playEnabled) { setQueuedAttack(null); if (canStrike(queuedAttack.uid, queuedAttack.target)) act(queuedAttack); }
    else if (!attackEnabled) setQueuedAttack(null);
  }, [queuedAttack, attackEnabled, playEnabled, canStrike, act]);

  // ── Mulligan ──
  const returning = me.hand.filter(uid => exchanges.includes(uid) && game.mulligan.eligible[view].includes(uid));
  // Keep the landing target mounted until the last confirmed draw reaches the hand.
  const dealing = animations.lift || flights.some(f => f.side === view && f.toZone === 'hand');
  const mulligan = {
    show: game.phase === 'mulligan' && !game.pending && !watching && !game.openingRemaining[view] && !dealing,
    selected: returning,
    /** Replacements still to draw after giving cards back; each from either deck stack on the table. */
    remaining: game.phase === 'mulligan' && !game.mulligan.confirmed[view] ? game.openingRemaining[view] : 0,
    enabled: game.phase === 'mulligan' && !game.mulligan.confirmed[view] && canControl(view) && !game.pending && !rollingDice && !strike && !flights.some(f => me.hand.includes(f.uid)) && !loading,
    toggle: (uid: string, on: boolean) => setExchanges(current => on ? [...current.filter(id => id !== uid), uid] : current.filter(id => id !== uid)),
    confirm: () => act(returning.length ? { type: 'mulligan', actor: view, uids: returning } : { type: 'keep', actor: view }),
  };

  // ── Session ──
  /** Back to the game menu. The match stays saved and can be resumed from there. */
  function leave() {
    if (remote) remote.leave();
    else router.push(puzzle ? puzzleListHref(puzzle.problem.fruit) : HOME_PATH);
  }
  /** Switching to another match (rematch, replay, back from a replay): nothing carries over. */
  function resetTable() {
    animations.reset();
    dice.reset();
    resetDrawInput();
    setView(home);
    setSelected(null);
    setAttacker(null);
    setQueuedAttack(null);
    setExchanges([]);
    setPanel(null);
    setPaused(false);
  }
  function rematch() { resetTable(); session.rematch(); }
  /** Edit mode on the position on the table. */
  function openEditor() {
    resetTable();
    session.startEdit();
  }
  /** Edit mode on the board the match started from. */
  function editStartingBoard() {
    resetTable();
    session.editStart();
  }
  function startReplay() { resetTable(); session.startReplay(); }
  /**
   * Opens the replay at the position after `at` commands, paused (形勢の詳細: look again at a move). The replay's
   * positions are worked out when it starts, so the jump waits for its timeline.
   */
  function replayFrom(at: number) {
    replayTarget.current = at;
    if (timeline) { seekReplay(at); setPaused(true); replayTarget.current = null; }
    else startReplay();
  }
  function stopReplay() { resetTable(); session.stopReplay(); }
  function undo() {
    animations.skipNext();
    undoCommand();
  }
  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void enterLandscape();
  }
  function clearSelection() {
    setPanel(null);
    setSelected(null);
    setAttacker(null);
    setQueuedAttack(null);
    cardChoice.cancel();
    drag.cancel();
  }

  return {
    game, mode, levels, view, me, panel, ready, busy: busy || cardChoice.submitting, paused, names, portraits, sleeves, remote, puzzle,
    assessment, assessable, showAssessment, setShowAssessment,
    setup, canRematch, canReplay, replaying, timeline, seekReplay, position, editBoard: openEditor, editStartingBoard,
    editing, edit: editBoard, picking, setPicking, session,
    error: error || saveError, canUndo,
    selected, attacker, pending, ours, playEnabled, attackEnabled, queuedAttack, waitingForcedDraw, cancelQueuedAttack: () => setQueuedAttack(null), cardChoice,
    animations, dice, drag, mulligan,
    intent: remote && (presentingOwn || remote.waiting) ? intent : null,
    pendingPlay, canControl, canStrike, canAttackNow, affordable, isOption, flying, deckReady,
    act, choose, play, adjust, clickDeck, clickSlot, clickHand, attackLeader,
    setPanel, setSelected, setAttacker, setView, setPaused, leave, undo, clearSelection, toggleFullscreen, rematch, startReplay, replayFrom, stopReplay,
  };
}
export type Board = ReturnType<typeof useBoard>;
