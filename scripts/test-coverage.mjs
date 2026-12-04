#!/usr/bin/env node
/**
 * ゲームエンジン・ルームサーバー・CPUサーバーのテストを網羅率つきで動かし、1つの表にまとめる。
 *
 *   pnpm run test:coverage                 # 3つとも
 *   pnpm run test:coverage room-server     # 一部だけ（名前を並べる）
 *   pnpm run test:coverage --report        # テストは動かさず、coverage/ にある結果から表だけ作る
 *
 * 出力（coverage/、Gitの管理外）:
 *   <テスト>.lcov  各テストの結果      lcov.info  合算（エディタで行ごとに見る用）
 *   summary.md     表（CIではジョブの概要にも出す）  cards.md  カードごとの状況（scripts/card-test-report.mjs）
 *
 * ルームサーバーの記録（PostgreSQL）のテストは TEST_HISTORY_DATABASE_URL があるときだけ動く。
 * 網羅率は、テストが1度も読み込まなかったファイルも0%として数える。
 * 下の MINIMUM を下回ると失敗する。テストを足して上がったら、そのぶん引き上げる。
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatLcov, mergeCoverage, parseLcov, percent, sourceFiles, totals, typeOnly, uncoveredRanges } from './lib/lcov.mjs';
import { cardReport } from './card-test-report.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'coverage');

const SUITES = {
  'game-core': {
    cwd: 'packages/game-core',
    before: ['pnpm', ['run', 'build']],
    files: ['tests/*.test.mjs'],
    reporter: './tests/rule-reporter.mjs',
  },
  'cpu-server': { cwd: 'services/cpu-server', files: ['tests/*.test.ts'] },
  'room-server': {
    cwd: 'services/room-server',
    // 記録のテストが読むゲームエンジンの dist を先に作る。
    before: ['pnpm', ['--filter', '@pplale/game-core', 'run', 'build']],
    args: ['--test-timeout=60000', '--test-force-exit'],
    files: ['tests/*.test.ts'],
    warn: () => !process.env.TEST_HISTORY_DATABASE_URL && '記録（PostgreSQL）のテストは TEST_HISTORY_DATABASE_URL がないので飛ばします。網羅率は下がります。',
  },
};

/** 表の区分。上から順に、最初に当てはまったものに入る。 */
const AREAS = [
  { name: 'カード効果', dir: 'packages/game-core/src/cards' },
  { name: 'CPU', dir: 'packages/game-core/src/ai' },
  { name: 'ルール・進行', dir: 'packages/game-core/src' },
  { name: 'ルームサーバー', dir: 'services/room-server/src' },
  { name: 'CPUサーバー', dir: 'services/cpu-server/src' },
];
/** 行の網羅率の下限（%）。CIの値（Redis・PostgreSQLつき）から少し下げてある。 */
const MINIMUM = {
  'カード効果': 99,
  'CPU': 97,
  'ルール・進行': 98,
  'ルームサーバー': 92,
  'CPUサーバー': 97,
};
/** 外部のサービスがないと一部のテストが飛ぶ区分。そのときは下限を見ない。 */
const NEEDS = { 'ルームサーバー': ['TEST_HISTORY_DATABASE_URL', 'REDIS_URL'] };
/** 起動するだけのファイル（テストではサーバーを関数として立てる）は表の対象外。 */
const ENTRY_POINTS = ['services/room-server/src/main.ts', 'services/room-server/src/history-main.ts', 'services/cpu-server/src/main.ts'];

const args = process.argv.slice(2);
const reportOnly = args.includes('--report');
const chosen = args.filter(arg => !arg.startsWith('--'));
for (const name of chosen) if (!SUITES[name]) { console.error(`知らないテスト: ${name}（${Object.keys(SUITES).join(' / ')}）`); process.exit(2); }
const names = chosen.length ? chosen : Object.keys(SUITES);

mkdirSync(out, { recursive: true });
const failed = [];
if (!reportOnly) for (const name of names) {
  const suite = SUITES[name], cwd = path.join(root, suite.cwd);
  console.log(`\n━━ ${name} ━━`);
  const warning = suite.warn?.();
  if (warning) console.log(`⚠ ${warning}`);
  if (suite.before) {
    const built = spawnSync(suite.before[0], suite.before[1], { cwd, stdio: 'inherit' });
    if (built.status !== 0) { failed.push(name); continue; }
  }
  const reporters = [
    '--test-reporter=spec', '--test-reporter-destination=stdout',
    '--test-reporter=lcov', `--test-reporter-destination=${path.join(out, `${name}.lcov`)}`,
    ...(suite.reporter ? [`--test-reporter=${suite.reporter}`, '--test-reporter-destination=stderr'] : []),
  ];
  const run = spawnSync(process.execPath, ['--enable-source-maps', '--test', '--experimental-test-coverage', ...reporters, ...(suite.args ?? []), ...suite.files], { cwd, stdio: 'inherit' });
  if (run.status !== 0) failed.push(name);
}

// ── まとめる ──
const results = Object.keys(SUITES).map(name => path.join(out, `${name}.lcov`)).filter(existsSync);
if (!results.length) { console.error('網羅率の結果がありません。先にテストを動かしてください。'); process.exit(1); }
const merged = mergeCoverage(...results.map(file => parseLcov(readFileSync(file, 'utf8'), path.join(root, SUITES[path.basename(file, '.lcov')].cwd))));
const areaOf = file => AREAS.find(area => file.startsWith(path.join(root, area.dir) + path.sep));
for (const file of [...merged.keys()]) if (!areaOf(file) || ENTRY_POINTS.some(entry => file === path.join(root, entry))) merged.delete(file);
// 読み込まれなかったファイル：型だけのものを除いて、全行が未実行として数える。
const unloaded = [];
for (const area of AREAS) for (const file of sourceFiles(path.join(root, area.dir))) {
  if (merged.has(file) || areaOf(file) !== area || typeOnly(file) || ENTRY_POINTS.some(entry => file === path.join(root, entry))) continue;
  const lines = new Map(readFileSync(file, 'utf8').split('\n').map((text, i) => [i + 1, text]).filter(([, text]) => text.trim() && !/^\s*(\/\/|\*|\/\*)/.test(text)).map(([no]) => [no, 0]));
  merged.set(file, { lines, branches: new Map(), functions: new Map() });
  unloaded.push(file);
}
writeFileSync(path.join(out, 'lcov.info'), formatLcov(merged, root));

const fmt = value => `${value.toFixed(1)}%`;
const rel = file => path.relative(root, file);
const md = ['## テストの網羅率', ''];
md.push(`対象: ${results.map(file => path.basename(file, '.lcov')).join('、')}${failed.length ? `　**失敗: ${failed.join('、')}**` : ''}`, '');
md.push('| 区分 | 行 | 分岐 | 関数 | 下限（行） |', '| --- | ---: | ---: | ---: | ---: |');
const below = [];
for (const area of AREAS) {
  const files = [...merged].filter(([file]) => areaOf(file) === area);
  if (!files.length) continue;
  const t = totals(files.map(([, cov]) => cov));
  const line = percent(t.lines);
  // 一部のテストだけ動かしたときは、ほかのテストが通す行が抜けるので下限を見ない。
  const missing = (NEEDS[area.name] ?? []).filter(name => !process.env[name]);
  const checked = (chosen.length === 0 || reportOnly) && !missing.length;
  const ok = !checked || line >= MINIMUM[area.name];
  if (!ok) below.push(`${area.name} ${fmt(line)} < ${MINIMUM[area.name]}%`);
  md.push(`| ${area.name} | ${fmt(line)} | ${fmt(percent(t.branches))} | ${fmt(percent(t.functions))} | ${MINIMUM[area.name]}%${ok ? '' : ' ❌'}${missing.length ? `（${missing.join('・')}がないので見ない）` : ''} |`);
}
const all = totals([...merged.values()]);
md.push(`| **合計** | **${fmt(percent(all.lines))}** | ${fmt(percent(all.branches))} | ${fmt(percent(all.functions))} | |`, '');

// 行の網羅率が低い順に。100%のファイルは載せない。
const weak = [...merged].map(([file, cov]) => ({ file, t: totals([cov]), cov })).filter(({ t }) => percent(t.lines) < 100).sort((a, b) => percent(a.t.lines) - percent(b.t.lines));
if (weak.length) {
  md.push('<details><summary>100%でないファイル（行の網羅率が低い順）</summary>', '', '| ファイル | 行 | 分岐 | 通っていない行 |', '| --- | ---: | ---: | --- |');
  for (const { file, t, cov } of weak) {
    const ranges = uncoveredRanges(cov);
    md.push(`| ${rel(file)}${unloaded.includes(file) ? '（テストから読み込まれていない）' : ''} | ${fmt(percent(t.lines))} | ${fmt(percent(t.branches))} | ${ranges.slice(0, 12).join(' ')}${ranges.length > 12 ? ' …' : ''} |`);
  }
  md.push('', '</details>', '');
}

const cards = cardReport(merged);
writeFileSync(path.join(out, 'cards.md'), cards.markdown);
md.push(cards.summary, '');

const summary = md.join('\n');
writeFileSync(path.join(out, 'summary.md'), summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n\n' + cards.markdown + '\n');

// ── 端末への表示 ──
console.log('\n━━ 網羅率 ━━');
for (const row of md.filter(line => line.startsWith('| ') && !line.startsWith('| ファイル') && !line.startsWith('| ---') && !line.includes('coverage/') && !weak.some(({ file }) => line.startsWith(`| ${rel(file)}`)))) console.log(row.replaceAll('**', ''));
console.log(`\n100%でないファイル ${weak.length}件・カードごとの状況は coverage/summary.md と coverage/cards.md に書きました。`);
console.log(cards.console);
if (below.length) console.error(`\n✖ 網羅率が下限を下回りました: ${below.join('、')}`);
if (failed.length) console.error(`\n✖ 失敗したテスト: ${failed.join('、')}`);
process.exit(failed.length || below.length ? 1 : 0);
