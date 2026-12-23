import type { Command, GameState, Side } from '@pplale/game-core';
import { stageRect } from '../stage/stageSpace';
import type { Rect } from './presenters';

const spells = ['charge', 'moon', 'rain', 'zero', 'veil', 'flare'] as const;
export type ShureiEffect = {
  spell: typeof spells[number];
  spots: Rect[];
  casting: boolean;
  delay: number;
  freeze: number;
};
export type Cast = { index: number; actor: Side; at: number };

// Capture positions before cards leave the field. A target is only known on the following choice.
export function shureiEffect(root: HTMLElement, game: GameState, command: Command, cast: Cast,
  captured: Map<string, Rect>, announceHit: number, pingHit: number): ShureiEffect | null {
  const { actor, index } = cast;
  const spell = spells[index];
  if (!spell || actor !== command.actor || game.players[actor].playable !== 'p_6') return null;
  const targeted = spell === 'charge' || spell === 'zero' || spell === 'veil';
  const casting = targeted && command.type === 'skill';
  const spots: Rect[] = [];
  const add = (rect?: Rect) => { if (rect) spots.push(rect); };
  let delay = 0, freeze = 0;
  if (command.type === 'choose') {
    if (!targeted || !game.pending) return null;
    add(captured.get(`unit:${command.option}`));
    // 「ゼロ」の声は約2.08秒。選択が遅くても短く凍らせてから砕く。操作は止めない。
    if (spell === 'zero') freeze = Math.max(260, pingHit, Math.min(1050, 2080 - (performance.now() - cast.at)));
  } else if (command.type === 'skill') {
    if (casting || spell === 'moon') {
      const selector = casting ? `[data-playable-side="${actor}"]` : `[data-player-counters="${actor}"] [data-resource="mp"]`;
      const element = root.querySelector(selector);
      if (element) add(stageRect(element));
    } else {
      for (const [side, player] of game.players.entries()) {
        if (spell === 'rain' && side === actor) continue;
        for (const uid of player.field) add(captured.get(`unit:${uid}`));
      }
      // Even an empty field has a centre for the shower.
      if (!spots.length && spell === 'rain') {
        const centre = root.querySelector(`[data-side="${1 - actor}"][data-slot="3"]`);
        if (centre) add(stageRect(centre));
      }
    }
    if (!casting) delay = announceHit;
  } else return null;
  return spots.length || spell === 'flare' ? { spell, casting, spots, delay, freeze } : null;
}
