import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fruits } from '@pplale/game-core';
import { deckFruitOptions, deckSearchMatcher, exactDeckFruitModes, fruitsOfCards, matchesDeckFruits, noFruitFilter } from '../src/lib/deckSearch.ts';

test('the lightweight web filters follow the game engine fruit order', () => {
  assert.deepEqual(deckFruitOptions, fruits);
});

test('deck fruits come from the cards, in release order, with no duplicates', () => {
  const catalog = { sweet: 'grape', yojo: 'strawberry', common: 'all' };
  assert.deepEqual(fruitsOfCards(['sweet', 'common', 'unknown', 'yojo', 'sweet'], id => catalog[id]), ['strawberry', 'grape']);
});

test('fruit constraints combine required, excluded and unrestricted fruits', () => {
  const modes = { ...noFruitFilter, strawberry: 'include', grape: 'exclude' };
  assert.equal(matchesDeckFruits(['strawberry', 'melon'], modes), true);
  assert.equal(matchesDeckFruits(['strawberry', 'grape', 'melon'], modes), false);
  assert.equal(matchesDeckFruits(['melon'], modes), false);
  assert.equal(matchesDeckFruits([], modes), false);
  assert.equal(matchesDeckFruits([], { ...noFruitFilter, grape: 'exclude' }), true);
});

test('an exact combination requires every included fruit and excludes all others', () => {
  const modes = exactDeckFruitModes(['grape', 'strawberry']);
  assert.equal(matchesDeckFruits(['strawberry', 'grape'], modes), true);
  assert.equal(matchesDeckFruits(['strawberry'], modes), false);
  assert.equal(matchesDeckFruits(['strawberry', 'grape', 'orange'], modes), false);
});

test('name and fruit queries normalize width and case and also apply the fruit buttons', () => {
  const names = { strawberry: 'いちご', grape: 'ぶどう', melon: 'めろん', orange: 'おれんじ' };
  const label = fruit => names[fruit];
  const strawberryOnly = exactDeckFruitModes(['strawberry']);
  const byName = deckSearchMatcher('ＰＵＰＵ　ﾃﾞｯｷ', strawberryOnly, label);
  assert.equal(byName('春のpupuでっき', ['strawberry']), true);
  assert.equal(byName('春のpupuでっき', ['strawberry', 'grape']), false);
  const byFruit = deckSearchMatcher('オレンジ', noFruitFilter, label);
  assert.equal(byFruit('小さなデッキ', ['orange']), true);
  assert.equal(byFruit('オレンジ気分', ['strawberry']), false);
  assert.equal(deckSearchMatcher('GRAPE', strawberryOnly, label)('春のデッキ', ['strawberry', 'grape']), false);
});

test('a random deck without a known composition can match a name search', () => {
  const label = fruit => fruit;
  assert.equal(deckSearchMatcher('おまかせ', noFruitFilter, label)('おまかせデッキ', null), true);
  assert.equal(deckSearchMatcher('strawberry', noFruitFilter, label)('おまかせデッキ', null), false);
  const exclusion = { ...noFruitFilter, grape: 'exclude' };
  assert.equal(deckSearchMatcher('', exclusion, label)('おまかせデッキ', null), false);
});
