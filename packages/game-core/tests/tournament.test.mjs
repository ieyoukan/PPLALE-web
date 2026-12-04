import test from 'node:test';
import assert from 'node:assert/strict';
import { championOf, matchPlayers, matchState, newTournament, roundName, winnerOf } from '../dist/tournament.js';

const people = n => Array.from({ length: n }, (_, i) => ({ member: `m${i}`, name: `P${i}` }));

test('tournament: 5 entrants fill a bracket of 8, each bye in its own first match and already won', () => {
  const t = newTournament('t', people(5));
  assert.equal(t.entrants.length, 8);
  assert.deepEqual(t.entrants.map(e => e?.name ?? null), ['P0', null, 'P1', null, 'P2', null, 'P3', 'P4']);
  assert.deepEqual(t.rounds.map(r => r.length), [4, 2, 1]);
  assert.deepEqual(t.rounds[0].map(m => m.winner), [0, 0, 0, null]);
  assert.deepEqual(matchPlayers(t, 0, 0), [0, null]);
  assert.deepEqual(['決勝', '準決勝', '1回戦'], [roundName(t, 2), roundName(t, 1), roundName(t, 0)]);
});

test('tournament: winners move on, states follow, and the champion is known only after the final', () => {
  const t = newTournament('t', people(4));
  assert.deepEqual([matchState(t, 0, 0), matchState(t, 1, 0)], ['ready', 'waiting']);
  t.rounds[0][0].table = 0;
  assert.equal(matchState(t, 0, 0), 'playing');
  t.rounds[0][0].winner = 1;
  t.rounds[0][1].winner = 0;
  assert.equal(matchState(t, 0, 0), 'done');
  assert.equal(winnerOf(t, 0, 0), 1);
  assert.deepEqual(matchPlayers(t, 1, 0), [1, 2]);
  assert.equal(matchState(t, 1, 0), 'ready');
  assert.equal(championOf(t), null);
  t.rounds[1][0].winner = 1;
  assert.equal(championOf(t), 2);
  assert.equal(winnerOf(t, 5, 0), null, 'a round that does not exist has no winner');
});

test('tournament: two entrants play the final at once', () => {
  const t = newTournament('t', people(2));
  assert.equal(t.rounds.length, 1);
  assert.equal(roundName(t, 0), '決勝');
});
