import { createValueEvaluator, valueModel } from '@pplale/game-core/ai';
import { HIDDEN_CARD, turnOf, viewFor } from '@pplale/game-core';
import type { Catalog } from '@pplale/game-core';
import type { RoomTrendPoint, RoomView } from '@pplale/game-core/room';
import type { Room } from './rooms.ts';

const evaluate = createValueEvaluator(valueModel);
const estimates = new Map<string, RoomView['assessment']>();
/** Only public cards feed the live estimate. Unrevealed hands and deck order never do. */
export function publicAssessment(room: Room, catalog: Catalog): RoomView['assessment'] {
    if (!room.state || room.state.phase !== 'playing') return undefined;
    const key = `${room.id}:${room.record?.id}:${room.state.revision}`;
    if (estimates.has(key)) return estimates.get(key);
    const state = viewFor(room.state, 'audience');
    for (const player of state.players) player.hand = player.hand.filter(uid => state.cards[uid].revealed);
    const publicCatalog: Catalog = { ...catalog, [HIDDEN_CARD]: { id: HIDDEN_CARD, name: '不明なカード', type: 'yojo', fruit: 'all', cost: 3, attack: 2, hp: 2, effect: '' } };
    const score = state.winner === null ? evaluate(state, 0, publicCatalog) / valueModel.scale : state.winner === 0 ? 20 : -20;
    const result = { win: 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, score)))), method: 'public-position-value-v1' as const };
    estimates.set(key, result);
    if (estimates.size > 500) estimates.delete(estimates.keys().next().value!);
    return result;
}

/** At most this many points per match (a long match keeps its latest ones). */
const TREND_LIMIT = 2000;
/**
 * Adds the table's position now to the trend of its match (a new match starts a new one). Only while it is
 * being played, as the board shows it; called after every change of a table.
 */
export function noteTrend(table: Room, catalog: Catalog) {
    const state = table.state, match = table.record?.id;
    if (!state || !match) { delete table.trend; return; }
    if (table.trend?.match !== match) table.trend = { match, points: [] };
    const assessment = publicAssessment(table, catalog);
    if (!assessment || state.phase !== 'playing') return;
    const { points } = table.trend;
    const turn = turnOf(state), point: RoomTrendPoint = [state.revision, Math.round(assessment.win * 1000), turn.order === 'first' ? 0 : 1, turn.number];
    const last = points.at(-1);
    if (last && last[0] >= point[0]) return;
    points.push(point);
    if (points.length > TREND_LIMIT) points.splice(0, points.length - TREND_LIMIT);
}
