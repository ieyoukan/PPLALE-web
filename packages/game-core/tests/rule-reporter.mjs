// テストが失敗したとき、関係するカードの効果文・実装の場所・裁定集の該当箇所を並べて出す。
// 「どのカードの、どのルールと食い違ったか」を、テストのコードを読まずにわかるようにする。
// 通常の結果表示（spec）とは別に、標準エラーへ出す:
//   node --test --test-reporter=spec --test-reporter-destination=stdout --test-reporter=./tests/rule-reporter.mjs --test-reporter-destination=stderr tests/*.test.mjs
import path from 'node:path';
import { FRUIT_NAMES, TYPE_NAMES, loadCards, loadRulings, loadTests, namesCard, root, rulingsByReference, rulingsFor, scriptRanges } from '../../../scripts/lib/card-rules.mjs';

const MAX_CARDS = 4;

function explain(failure, data) {
  const { cards, rulings, tests, scripts } = data;
  const file = failure.file ? path.relative(root, failure.file.replace(/^file:\/\//, '')) : '';
  const test = tests.find(t => t.file === file && Math.abs(t.line - (failure.line ?? 0)) <= 1);
  const error = failure.details?.error;
  const cause = error?.cause ?? error;
  let reason = String(cause?.message ?? '').split('\n')[0];
  // 自動で作られた文（Expected values to be…）より、実際の値と期待した値のほうがわかりやすい。
  if (cause?.generatedMessage && 'expected' in cause) reason = `実際は ${JSON.stringify(cause.actual)}、期待は ${JSON.stringify(cause.expected)}`;
  // テスト名で名指ししたカードを優先し、なければテストの中で使ったカード。
  let ids = Object.values(cards).filter(card => namesCard(failure.name, card)).map(card => card.id);
  if (!ids.length && test) ids = [...test.ids].filter(id => cards[id]);
  const out = [`✖ ${failure.name}`, `  ${file}${failure.line ? `:${failure.line}` : ''}`];
  if (reason) out.push(`  食い違い: ${reason}`);
  for (const id of ids.slice(0, MAX_CARDS)) {
    const card = cards[id], script = scripts.get(id);
    out.push('', `  ■ ${card.id} ${card.name}（${FRUIT_NAMES[card.fruit] ?? card.fruit}・${TYPE_NAMES[card.type] ?? card.type}）コスト${card.cost}${card.type === 'yojo' ? `  ${card.attack}/${card.hp}` : ''}`);
    if (card.effect) out.push(...card.effect.split('\n').map(line => `    ${line}`));
    if (script) out.push(`    実装: ${script.shared ? `${script.file}（共通の処理）` : script.ranges.map(([a, b]) => `${script.file}:${a}-${b}`).join('、')}`);
    for (const ruling of rulingsFor(card, rulings).slice(0, 5)) out.push(`    裁定: docs/game-rules.md:${ruling.line}（${ruling.section}）${ruling.text.split('\n')[0].slice(0, 140)}`);
  }
  if (ids.length > MAX_CARDS) out.push(`  ほか ${ids.slice(MAX_CARDS).join(' ')}`);
  for (const ruling of rulingsByReference(failure.name, rulings)) out.push('', `  テスト名の裁定: docs/game-rules.md:${ruling.line}（${ruling.section}）`);
  return out.join('\n');
}

export default async function* ruleReporter(source) {
  const failures = [];
  for await (const event of source) {
    // 子のテストが失敗した親（ファイル全体など）は重ねて出さない。
    if (event.type === 'test:fail' && event.data.details?.error?.failureType !== 'subtestsFailed') failures.push(event.data);
  }
  if (!failures.length) return;
  const data = { cards: loadCards(), rulings: loadRulings(), tests: loadTests(), scripts: scriptRanges() };
  yield `\n━━ 失敗したテストと、関係するカード・裁定（${failures.length}件） ━━\n`;
  for (const failure of failures) yield explain(failure, data) + '\n\n';
}
