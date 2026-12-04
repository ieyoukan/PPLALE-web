#!/usr/bin/env node
/**
 * カードごとに「効果の実装がテストで通ったか・どのテストが名指ししているか・裁定があるか」をまとめる。
 * カードのルールの確かめ漏れを、カード名で見つけられるようにする。
 *
 *   pnpm run cards:tests            # coverage/lcov.info があれば実装の網羅率も入れる
 *   pnpm run cards:tests y_31 ほーずき   # 指定したカードの詳細（実装の場所・テスト・裁定）
 *
 * 印:
 *   🔴 効果の実装に、テストで1度も通っていない行がある（その処理を確かめるテストがない）
 *   🟡 どのテストの名前にも出てこない（実装は通っていても、効果を確かめたテストかわからない）
 *   📜 裁定集（docs/game-rules.md）にこのカードの裁定がある
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLcov } from './lib/lcov.mjs';
import { FRUIT_NAMES, TYPE_NAMES, loadCards, loadRulings, loadTests, namesCard, root, rulingsFor, scriptRanges } from './lib/card-rules.mjs';

/** カードごとの状況。`coverage` は合算した網羅率（なければ実装の行は見ない）。 */
export function cardRows(coverage) {
  const cards = loadCards(), rulings = loadRulings(), tests = loadTests(), scripts = scriptRanges();
  return Object.values(cards).filter(card => scripts.has(card.id)).map(card => {
    const script = scripts.get(card.id);
    const file = path.join(root, script.file), cov = coverage?.get(file);
    const lines = cov ? script.ranges.flatMap(([from, to]) => [...cov.lines].filter(([no]) => no >= from && no <= to)) : [];
    const missed = lines.filter(([, hits]) => hits === 0).map(([no]) => no).sort((a, b) => a - b);
    const named = tests.filter(test => namesCard(test.title, card));
    const used = tests.filter(test => test.ids.has(card.id) && !named.includes(test));
    return { card, script, lines: lines.length, missed, named, used, rulings: rulingsFor(card, rulings) };
  });
}

const label = card => `${card.id} ${card.name}（${FRUIT_NAMES[card.fruit] ?? card.fruit}${card.type !== 'yojo' ? `・${TYPE_NAMES[card.type] ?? card.type}` : ''}）`;
const order = { strawberry: 0, grape: 1, melon: 2, orange: 3, all: 4 };
const byFruit = (a, b) => (order[a.card.fruit] ?? 9) - (order[b.card.fruit] ?? 9) || a.card.id.localeCompare(b.card.id, 'en', { numeric: true });

/** 網羅率の表に入れる要約・カードごとの表（Markdown）・端末向けの短い一覧。 */
export function cardReport(coverage) {
  const rows = cardRows(coverage).sort(byFruit);
  const red = rows.filter(row => row.missed.length), yellow = rows.filter(row => !row.missed.length && !row.named.length);
  const ruled = rows.filter(row => row.rulings.length);
  const summary = [
    '### カードごとの確かめ',
    '',
    `効果のあるカード ${rows.length}枚のうち、🔴 実装に未テストの行があるカード **${red.length}枚**、🟡 テスト名に出てこないカード **${yellow.length}枚**。` +
      ` 📜 裁定のあるカード ${ruled.length}枚のうち、テスト名に出てこないもの ${ruled.filter(row => !row.named.length).length}枚。`,
    '詳しくは下の「カードごとの状況」（手元では coverage/cards.md、1枚ずつなら `pnpm run cards:tests <ID か名前>`）。',
  ].join('\n');

  const md = ['## カードごとの状況', '', '🔴 実装に未テストの行がある　🟡 テスト名に出てこない　📜 裁定あり', ''];
  md.push('| | カード | 実装 | 未テストの行 | テスト名 | ほかに使うテスト | 裁定 |', '| --- | --- | --- | --- | ---: | ---: | ---: |');
  for (const row of [...red, ...yellow, ...rows.filter(row => !red.includes(row) && !yellow.includes(row))]) {
    const mark = (row.missed.length ? '🔴' : !row.named.length ? '🟡' : '') + (row.rulings.length ? '📜' : '');
    const where = row.script.shared ? `${row.script.file}（共通の処理）` : `${row.script.file}:${row.script.ranges[0][0]}`;
    md.push(`| ${mark} | ${label(row.card)} | ${where} | ${row.missed.join(' ') || (coverage && !row.script.shared ? '—' : '')} | ${row.named.length} | ${row.used.length} | ${row.rulings.length} |`);
  }
  const consoleText = [
    `カード: 効果のある ${rows.length}枚 / 🔴 実装に未テストの行 ${red.length}枚 / 🟡 テスト名に出てこない ${yellow.length}枚`,
    ...red.map(row => `  🔴 ${label(row.card)}  ${row.script.file}: ${row.missed.join(' ')}`),
  ].join('\n');
  return { summary, markdown: md.join('\n'), console: consoleText, rows };
}

/** 1枚ずつの詳細。 */
function detail(row) {
  const { card } = row;
  const out = [`■ ${label(card)}　コスト${card.cost}${card.type === 'yojo' ? `　${card.attack}/${card.hp}` : ''}`];
  if (card.effect) out.push(...card.effect.split('\n').map(line => `  ${line}`));
  out.push('', `実装: ${row.script.shared ? `${row.script.file}（共通の処理）` : row.script.ranges.map(([a, b]) => `${row.script.file}:${a}-${b}`).join('、')}`);
  if (row.lines) out.push(row.missed.length ? `  🔴 テストで通っていない行: ${row.missed.join(' ')}` : '  実装の行はすべてテストで通っている');
  out.push(`テスト名で名指し: ${row.named.length}件`, ...row.named.map(test => `  ${test.file}:${test.line}  ${test.title}`));
  if (row.used.length) out.push(`ほかにこのカードを使うテスト: ${row.used.length}件`, ...row.used.slice(0, 10).map(test => `  ${test.file}:${test.line}  ${test.title}`), ...(row.used.length > 10 ? ['  …'] : []));
  out.push(`裁定: ${row.rulings.length}件`, ...row.rulings.map(ruling => `  docs/game-rules.md:${ruling.line}（${ruling.section}）${ruling.text.split('\n')[0].slice(0, 120)}`));
  return out.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const lcov = path.join(root, 'coverage/lcov.info');
  const coverage = existsSync(lcov) ? parseLcov(readFileSync(lcov, 'utf8'), root) : null;
  const queries = process.argv.slice(2);
  if (queries.length) {
    const rows = cardRows(coverage);
    for (const query of queries) {
      const hits = rows.filter(row => row.card.id === query || row.card.name.includes(query));
      if (!hits.length) console.log(`「${query}」に当たるカードがありません。`);
      for (const row of hits) console.log(detail(row) + '\n');
    }
  } else {
    if (!coverage) console.log('coverage/lcov.info がないので、実装の行は見ません（pnpm run test:coverage で作れます）。\n');
    const report = cardReport(coverage);
    console.log(report.console);
    const yellow = report.rows.filter(row => !row.missed.length && !row.named.length).sort(byFruit);
    if (yellow.length) console.log(yellow.map(row => `  🟡 ${label(row.card)}`).join('\n'));
  }
}
