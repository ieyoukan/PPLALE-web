import test from 'node:test';
import assert from 'node:assert/strict';
import { changesBetween, viewFor } from '../dist/index.js';
import { arena, catalog, choose, draws, field, hand, optionIds, playFirst, run } from './helpers.mjs';

const end = s => draws(run(s, { type: 'end', actor: s.active }));
const rolls = changes => changes.filter(change => change.kind === 'roll');
const logSince = (before, after) => after.log.slice(before.log.length);

function board(seed) {
  let s = end(arena({ me: { hand: ['s_28'], field: ['y_17'] }, foe: { playable: 'p_8', hand: ['y_127'] } }));
  const [target] = hand(s, 1);
  assert.equal(s.cards[target].evasion, 5);
  s = playFirst(s, 'y_127');
  assert.ok(field(s, 1).includes(target));
  assert.equal(s.cards[target].evasion, 4);
  s = end(s);
  s.rng = seed;
  return [s, target];
}

function checkRoll(t, command, before, after, face) {
  const changes = changesBetween(before, after);
  const log = logSince(before, after);
  const room = [0, 1].map(viewer => {
    const beforeView = viewFor(before, viewer), afterView = viewFor(after, viewer);
    return { viewer, effectRoll: afterView.effectRoll ?? null, rolls: rolls(changesBetween(beforeView, afterView)), log: logSince(beforeView, afterView) };
  });
  t.diagnostic(JSON.stringify({ command, revision: after.revision, effectRoll: after.effectRoll ?? null, changes, log, room }));
  assert.equal(after.revision, before.revision + 1);
  assert.deepEqual(after.effectRoll, face === undefined ? undefined : { revision: after.revision, side: 1, value: face, cardId: 'y_127' });
  const expected = face === undefined ? [] : [{ kind: 'roll', side: 1, value: face, cardId: 'y_127' }];
  assert.deepEqual(rolls(changes), expected);
  for (const view of room) {
    assert.deepEqual(view.effectRoll, after.effectRoll ?? null);
    assert.deepEqual(view.rolls, expected);
    assert.deepEqual(view.log, log);
  }
}

for (const [seed, face] of [[600, 3], [700, 4]]) {
  test(`s_28 first Chai vs p_8/y_127: roll ${face} is shown and the outcome is logged`, t => {
    const [before, target] = board(seed);
    const played = playFirst(before, 's_28');
    checkRoll(t, 'play', before, played);
    assert.deepEqual([played.pending?.task.op, played.pending?.task.actor, optionIds(played)], ['destroy', 0, [target]]);
    assert.ok(logSince(before, played).some(line => line.includes(`「${catalog.s_28.name}」をプレイ`)));
    const resolved = choose(played, target);
    checkRoll(t, 'choose target', played, resolved, face);
    assert.equal(resolved.pending, null);
    assert.equal(resolved.players[1].skills[1], played.players[1].skills[1]);
    assert.equal(resolved.players[0].pp, played.players[0].pp + 1);
    assert.equal(field(resolved, 1).includes(target), face >= 4);
    assert.equal(resolved.players[1].nap.includes(target), face < 4);
    const log = logSince(played, resolved);
    assert.deepEqual(log, face >= 4
      ? ['ひらくぅ。がおにごっこで回避']
      : ['ひらくぅ。のおにごっこ失敗（出目3）', 'ひらくぅ。がお昼寝場所へ']);
  });

  test(`p_8/y_127 under attack: declining emergency evasion rolls ${face}`, t => {
    const [before, target] = board(seed);
    const attacked = run(before, { type: 'attack', actor: 0, uid: field(before)[0], target });
    checkRoll(t, 'attack', before, attacked);
    assert.deepEqual([attacked.pending?.task.op, attacked.pending?.task.actor, optionIds(attacked)], ['skillReaction', 1, ['skip', '1']]);
    const resolved = choose(attacked, 'skip');
    checkRoll(t, 'decline emergency evasion', attacked, resolved, face);
    assert.equal(resolved.cards[target].damage, face >= 4 ? 0 : catalog.y_17.attack);
    assert.equal(logSince(attacked, resolved).includes('ひらくぅ。がおにごっこで攻撃を回避'), face >= 4);
  });
}
