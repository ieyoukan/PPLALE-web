'use client';

// 同じルーム内で準備・対戦・観戦・結果を切り替える。机と床は維持し、カードと対戦コードは準備中に先読みする。
import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react';
import Link from 'next/link';
import type { GameState } from '@pplale/game-core';
import type { RoomView } from '@pplale/game-core/room';
import { revealedMatchCardIds, roomMatchCardIds } from '@/lib/game/matchAssets';
import { BoardTable } from '../BoardEmulator';
import { useRoomSession } from '../room/useRoomSession';
import boardStyles from '../BoardEmulator.module.css';
import link from '../room/Room.module.css';
import { GameIcon } from '@/components/shared/ui/GameIcon';
import { PlazaTable, tournamentTables } from './PlazaTable';
import { TableBar } from './TableBar';
import { TournamentPull } from './TournamentPull';
import { moveTable, useTableSlide } from './tableSlide';
import { guestIcon, useProfiles } from '@/components/shared/player/useProfiles';
import { usePlaza } from './PlazaProvider';
import { useI18n } from '@/i18n/LocaleProvider';
import styles from './Plaza.module.css';

type Played = RoomView & { game: GameState };

const tableOf = (view: RoomView) => view.plaza?.table ?? 0;

export function PlazaRoom({ view: live, onMenu }: { view: RoomView; onMenu: () => void }) {
  // Moving to another table: the one being left keeps its view until it has slid away.
  const { view, slide, out, ready: slideReady, done: slid } = useTableSlide(live, tableOf);
  // A finished match stays on this screen (even once the table is back) until this person leaves it.
  const [result, setResult] = useState<Played | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  useEffect(() => {
    if (view.game && view.status === 'finished') setResult(view as Played);
    else if (view.status === 'playing') setResult(null);
  }, [view]);
  // A result belongs to its table: moving to another table leaves it behind.
  const table = view.plaza?.table ?? 0;
  const current = view.game && (view.status === 'playing' || view.status === 'finished') ? view as Played : result && (result.plaza?.table ?? 0) === table ? result : null;
  const shown = current && !(current.status === 'finished' && current.matchId === dismissed) ? current : null;
  const [visitedLobby, setVisitedLobby] = useState(!view.game);
  useEffect(() => { if (!shown) setVisitedLobby(true); }, [shown]);
  const done = useCallback(() => setDismissed(shown?.matchId ?? null), [shown?.matchId]);
  // Those in the room see its name on the tab (the shared link's title only says what the link may).
  const name = view.plaza?.name;
  const { t } = useI18n();
  const title = name ? t('{name}｜ぷぷりえーる', { name }) : '';
  useEffect(() => { if (title) document.title = title; }, [title]);
  const prepared = useMatchAssets(roomMatchCardIds((shown ?? view).rules), shown);
  // The room and its geometry remain mounted through play, results, rematches and spectating.
  return <PlazaTable view={view} onMenu={onMenu} slide={{ ...slide, pending: !!shown && !prepared, out, ready: slideReady, done: slid }} match={shown && prepared ? {
    viewer: shown.watching ? 0 : shown.seat, animate: visitedLobby,
    content: <PlazaMatch key={`${shown.plaza?.table ?? 0}:${shown.match}:${shown.watching ? 'watch' : shown.seat}`} initial={shown} onDone={done} onMenu={onMenu} />,
  } : undefined} />;
}

/** Download the pool while waiting; decode the first revealed cards before the camera moves.
 * Later draws do not restart this gate or unmount the live board. */
function useMatchAssets(ids: string[], initial: Played | null) {
  const pool = ids.join('|');
  const key = initial ? `${initial.id}:${initial.plaza?.table ?? 0}:${initial.match}:${initial.watching ? 'watch' : initial.seat}:${pool}` : '';
  const firstCards = useEffectEvent(() => initial ? revealedMatchCardIds(initial.game) : []);
  const [ready, setReady] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void import('@/lib/game/prepareMatch').then(({ prepareMatchAssets }) => prepareMatchAssets(pool.split('|'), { signal: controller.signal, decode: false })).catch(() => {});
    return () => controller.abort();
  }, [pool]);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController(), cards = firstCards();
    void import('@/lib/game/prepareMatch').then(({ prepareMatchAssets }) => prepareMatchAssets(cards, { signal: controller.signal }))
      .catch(() => {}).then(() => { if (!controller.signal.aborted) setReady(key); });
    return () => controller.abort();
  }, [key]);
  return !key || ready === key;
}

function PlazaMatch({ initial, onDone, onMenu }: { initial: Played; onDone: () => void; onMenu: () => void }) {
  const plaza = usePlaza(), { send, subscribe, linked, presented, presentation, view } = plaza;
  const { t } = useI18n();
  const room = useMemo(() => ({ send, subscribe, linked, presented, presentation }), [send, subscribe, linked, presented, presentation]);
  const seated = !initial.watching;
  // After the match: a player who leaves the result gives up the seat; one who plays again keeps it.
  const onLeave = useCallback(() => { if (seated) void send({ action: 'stand' }).catch(() => {}); onDone(); }, [seated, send, onDone]);
  const rematch = useCallback(() => { void send({ action: 'rematch' }).catch(() => {}); onDone(); }, [send, onDone]);
  const options = useMemo(() => ({ rematch, menu: onMenu }), [rematch, onMenu]);
  const session = useRoomSession({ room, initial, seat: initial.seat, onLeave, plaza: options });
  const people = view?.plaza?.members.filter(member => member.online).length ?? 0;
  const [moving, setMoving] = useState(false);
  const profiles = useProfiles(view?.plaza?.tournament?.entrants.map(entrant => entrant?.profileId) ?? []);
  const iconOf = (member?: string, profileId?: string) => profileId && profiles[profileId] ? profiles[profileId].iconCardId : guestIcon(member ?? '');
  const look = (table: number) => {
    setMoving(true);
    void moveTable(table > (view?.plaza?.table ?? 0) ? 1 : -1, send({ action: 'look', table })).catch(() => {}).finally(() => setMoving(false));
  };
  // The players of a finished match may watch it again (its recording is theirs).
  const replay = view?.status === 'finished' && view.matchId === initial.matchId ? view.replayId : undefined;
  return <>
    <BoardTable session={session} />
    {replay && <aside className={link.spectatorTools}><Link href={`/game/replay/?id=${replay}`}>{t('リプレイを見る ▶')}</Link></aside>}
    {/* Whoever only watches may go to another table from the board, and the players too once their match is over
        (going gives up the seat, as leaving the result does). */}
    {(initial.watching || view?.status !== 'playing') && view?.plaza && (view.plaza.tables && view.plaza.tables.length > 1 || view.plaza.tournament) && <div className={styles.watchTables} data-over-result={view.status !== 'playing' || undefined}>
      <TableBar tables={view.plaza.tables ?? []} current={view.plaza.table ?? 0} owner={false} busy={moving} compact tournament={tournamentTables(view.plaza)} onLook={look} onAdd={() => {}} onRemove={() => {}} />
      <TournamentPull room={view.plaza} roomId={view.id} busy={moving} compact iconOf={iconOf} ask={() => {}} onLook={look} />
    </div>}
    {/* On the board's right rail, where nothing of the match is: the room and the game's menu. */}
    <button className={`${boardStyles.infoButton} ${styles.roomTool}`} aria-label={t('ルーム（{count}人）', { count: people })} onClick={onMenu}>
      <GameIcon name="people" /><small>{t('ルーム')}</small><b aria-hidden="true">{people}</b>
    </button>
    {!linked && <p className={`${link.badge} ${link.badgeDown}`} role="status">{t('ルームサーバーに再接続しています…')}</p>}
  </>;
}
