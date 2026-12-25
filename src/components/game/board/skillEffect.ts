import { skillAt } from '@pplale/game-core';
import type { Change, Command, GameState, Side } from '@pplale/game-core';
import { skillClip } from '@/lib/game/skillVoice';
import { stageRect } from '../stage/stageSpace';
import type { Presentation, Rect, Scene } from './presenters';

export type Cast = {
  playable: string;
  actor: Side;
  index: number;
  at: number;
  name: NonNullable<ReturnType<typeof skillClip>>['name'];
};

// 「使う」を選んだ回避だけが新しい発動。対象選択と連続ドローは同じ台詞の続き。
export function startCast(game: GameState, command: Command): Cast | null {
  const { actor } = command, player = game.players[actor];
  const index = command.type === 'skill' ? command.index
    : command.type === 'choose' && game.pending?.task.op === 'skillReaction' && command.option !== 'skip'
      ? Number(command.option) : undefined;
  if (index === undefined || skillAt(player, index)?.extra !== undefined) return null;
  const clip = skillClip(player.playable, index);
  return clip ? { playable: player.playable, actor, index, name: clip.name, at: performance.now() } : null;
}

// Only a prompt belonging to this skill may carry its effect on to the next command.
export function followCast(cast: Cast | null, game: GameState, command: Command) {
  if (!cast || command.type !== 'choose' || cast.actor !== command.actor) return null;
  const task = game.pending?.task;
  switch (cast.name) {
    case 'common': return task?.op === 'keyword' ? cast : null;
    case 'absolute-zero': return task?.op === 'destroy' ? cast : null;
    case 'frostburn-veil': return task?.op === 'buff' ? cast : null;
    case 'charm': return task?.op === 'immobilize' ? cast : null;
    case 'punish': return task?.op === 'punish' ? cast : null;
    case 'invite': return task?.op === 'stealUnit' ? cast : null;
    case 'greedy': return task?.op === 'draw' && task.deck === 'yojo' ? cast : null;
    default: return null;
  }
}

export type Mark = 'candy' | 'plaster' | 'shield' | 'heart' | 'crown' | 'hammer' | 'bear' | 'paw'
  | 'wing' | 'charm' | 'lock' | 'charge' | 'gem';
export type SkillSpot = {
  mark: Mark;
  rect: Rect;
  delay: number;
  offset: number;
  small: boolean;
  followUnit?: string;
};
export type SkillEvent = { cast: Cast; command: Command; attacked?: string };

// Use the actual result, including random targets, both ends of a transfer and cards already removed.
// Keep the art and the pop-up numbers clear by drawing at the edge facing the middle of the table.
export function skillSpots({ cast, command, attacked }: SkillEvent, scene: Scene, changes: Change[], seen: Presentation,
  root: HTMLElement, drawDuration: number) {
  const { actor, name, playable } = cast;
  const { before, after, rect } = scene;
  const spots: SkillSpot[] = [];
  const add = (mark: Mark, box?: Rect, delay = 0, offset = 0, small = false, followUnit?: string) => {
    if (box) spots.push({ mark, rect: box, delay, offset, small, followUnit });
  };
  const portrait = root.querySelector(`[data-playable-side="${actor}"]`);
  const caster = portrait ? stageRect(portrait) : undefined;
  const points = rect({ leader: actor }, 'after');
  const target = command.type === 'choose' ? rect({ unit: command.option }, 'before') : undefined;
  const elapsed = performance.now() - cast.at;
  // A second accent follows the voice. After an opponent cut-in or a long choice, keep it close to impact.
  const accent = (beat: number) => Math.max(150, beat - elapsed);

  switch (name) {
    case 'common': {
      const signature: Record<string, Mark> = { p_2: 'candy', p_3: 'heart', p_4: 'crown', p_5: 'paw', p_8: 'charm' };
      if (command.type === 'skill') add(signature[playable], caster);
      else {
        add('charge', target);
        add(signature[playable], target, 185, 27, true);
      }
      break;
    }
    case 'borrow': {
      add('candy', caster);
      const pp = rect({ pp: actor }, 'after');
      add('gem', pp, accent(570), -34);
      add('gem', pp, Math.max(accent(570) + 230, accent(1250)), 34);
      break;
    }
    case 'first-aid':
      add('plaster', points);
      if (after.players[actor].skills[0] > before.players[actor].skills[0]) add('charge', caster, accent(500));
      break;
    case 'sweets':
      add('candy', points);
      for (const change of changes) {
        if (change.kind === 'keywords' && change.added.includes('guard')) add('shield', rect({ unit: change.uid }, 'after'), accent(420));
      }
      break;
    case 'cheer':
      add('heart', points);
      add('heart', points, accent(470), -49, true);
      add('heart', points, Math.max(accent(470) + 190, accent(920)), 49, true);
      break;
    case 'leadership':
      add('crown', caster);
      after.players[actor].field.forEach((uid, i) => add('crown', rect({ unit: uid }, 'after'), accent(760) + i * 65));
      break;
    case 'punish':
      if (command.type === 'skill') add('hammer', caster);
      else for (const flight of seen.flights) {
        if (flight.fromZone === 'field' && flight.side !== actor && flight.toZone === 'nap') add('hammer', flight.from);
      }
      break;
    case 'invite':
      if (command.type === 'skill') add('bear', caster);
      else {
        add('paw', target);
        const move = seen.flights.find(f => f.fromZone === 'field' && f.toZone === 'field' && f.side !== actor);
        if (move) add('bear', move.to, Math.max(0, move.delay + drawDuration - 180));
      }
      break;
    case 'greedy':
      if (command.type === 'skill') add('bear', rect({ pile: [actor, 'yojo'] }, 'before'));
      else for (const flight of seen.flights) {
        if (flight.fromZone === 'yojo' && flight.toZone === 'hand') add('paw', flight.from, 0, before.pending?.task.count === 2 ? -24 : 24);
      }
      break;
    case 'evade': {
      // ルームの相手・観戦者には subject が届かない。公開済みの攻撃対象を使う。
      const uid = before.pending?.task.subject ?? attacked;
      add('wing', uid ? rect({ unit: uid }, 'before') : caster, 0, 0, false, uid);
      break;
    }
    case 'charm':
      if (command.type === 'skill') add('charm', caster);
      else {
        add('charm', target);
        // 「むちゅー」の前の間。すぐ選んでもカードに印が残るうちに鍵を閉じる。
        if (changes.some(c => c.kind === 'keywords' && c.added.includes('immobile'))) {
          add('lock', target, Math.min(650, accent(1690)), 22);
        }
      }
      break;
  }
  return spots;
}
