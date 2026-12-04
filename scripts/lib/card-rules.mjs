// カードと「どこで実装し、どのテストが確かめ、どの裁定があるか」を結びつける。
// テストの失敗表示（packages/game-core/tests/rule-reporter.mjs）とカードごとの報告（scripts/card-test-report.mjs）が使う。
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => readFileSync(path.join(root, rel), 'utf8');

export const FRUIT_NAMES = { strawberry: 'イチゴ', grape: 'ぶどう', melon: 'メロン', orange: 'オレンジ', all: '共通', none: 'なし' };
/** 裁定の文で、カード名の前に付くフルーツの書き方。 */
const FRUIT_PREFIXES = { strawberry: ['イチゴの', 'いちごの'], grape: ['ぶどうの', 'ブドウの'], melon: ['メロンの', 'めろんの'], orange: ['オレンジの', 'おれんじの'] };
export const TYPE_NAMES = { yojo: '幼女', sweet: 'お菓子', playable: 'プレイアブル', token: 'トークン' };

/** カードID → カード（日本語版のデータ）。 */
export function loadCards() {
  const data = name => JSON.parse(read(`src/data/${name}.json`))[name];
  return Object.fromEntries(['yojo', 'sweet', 'playable', 'tokenYojo', 'token'].flatMap(data).map(card => [card.id, card]));
}

export const CARD_ID = /\b(?:y|s|p)_\d+\b|\btoken_[a-z]+\b/g;

// ── 裁定集 ──

/**
 * docs/game-rules.md を、見出しごとの節と、表の行（1行が1つの裁定）に分ける。
 * @returns {{ section: string, line: number, text: string }[]}
 */
export function loadRulings() {
  const lines = read('docs/game-rules.md').split('\n');
  const rulings = [];
  let section = '', start = 0, body = [], fruit;
  const flush = () => { if (section && body.some(text => text.trim())) rulings.push({ section, line: start, text: body.join('\n').trim(), fruit }); };
  lines.forEach((text, i) => {
    if (/^#{2,4} /.test(text)) {
      flush(); section = text.replace(/^#+ /, ''); start = i + 1; body = [];
      // 「5. ぶどうタイプのFAQ」の下の裁定は、ぶどうのカードのこと。
      if (text.startsWith('## ')) fruit = Object.entries(FRUIT_NAMES).find(([key, name]) => key !== 'all' && text.includes(name))?.[0];
    }
    else if (/^\| /.test(text) && !/^\| -/.test(text) && !/^\| 場面 \|/.test(text)) rulings.push({ section, line: i + 1, text: text.replace(/^\| | \|$/g, '').replace(/ \| /, '：'), fruit });
    else body.push(text);
  });
  flush();
  return rulings;
}

/** その裁定がこのカードのことか。同じ名前の別フルーツのカードの裁定は除く。 */
export function mentions(text, card, fruit) {
  if (hasId(text, card.id)) return true;
  if (!card.name || card.name.length < 2) return false;
  let at = text.indexOf(card.name);
  if (at < 0) return false;
  const own = FRUIT_PREFIXES[card.fruit] ?? [];
  const others = Object.entries(FRUIT_PREFIXES).filter(([fruit]) => fruit !== card.fruit).flatMap(([, list]) => list);
  for (; at >= 0; at = text.indexOf(card.name, at + 1)) {
    const before = text.slice(Math.max(0, at - 5), at), after = text.slice(at + card.name.length, at + card.name.length + 7);
    // 「ほーずき（メロン）」のように後ろに書くこともある。
    const suffix = Object.entries(FRUIT_NAMES).find(([key, name]) => key !== 'all' && after.startsWith(`（${name}`))?.[0];
    if (own.some(prefix => before.endsWith(prefix)) || suffix === card.fruit) return true;
    if (!others.some(prefix => before.endsWith(prefix)) && !suffix && (!fruit || fruit === card.fruit)) return true;
  }
  return false;
}

export const rulingsFor = (card, rulings) => rulings.filter(ruling => mentions(ruling.text, card, ruling.fruit));

/** `y_3` が `y_31` に当たらないように、IDの前後を見る。 */
// eslint-disable-next-line security/detect-non-literal-regexp -- カードIDは英数字と_だけ
export const hasId = (text, id) => new RegExp(`(?<![A-Za-z0-9_])${id}(?![A-Za-z0-9_])`).test(text);

/** テスト名の「rule 6.1」などから、その節の裁定を引く。 */
export function rulingsByReference(text, rulings) {
  const found = [];
  for (const [, number] of text.matchAll(/\brule (\d+(?:\.\d+)?)/gi)) {
    found.push(...rulings.filter(ruling => ruling.section.startsWith(`${number}.`) || ruling.section.startsWith(`${number} `)).slice(0, 1));
  }
  return found;
}

// ── 実装 ──

const SCRIPT_FILES = ['packages/game-core/src/cards', 'packages/game-core/src/playables/skills.ts'];

/**
 * カードIDごとの、効果の実装がある行の範囲。`s_28: chai` のように共通の処理を指すだけのものは shared。
 * @returns {Map<string, { file: string, ranges: [number, number][], shared: boolean }>}
 */
export function scriptRanges() {
  const files = SCRIPT_FILES.flatMap(rel => rel.endsWith('.ts') ? [rel] : readdirSync(path.join(root, rel)).filter(name => name.endsWith('.ts')).map(name => `${rel}/${name}`));
  const found = new Map();
  for (const rel of files) {
    const text = read(rel);
    const offsets = [0];
    for (let i = 0; i < text.length; i++) if (text[i] === '\n') offsets.push(i + 1);
    const lineAt = index => { let lo = 0, hi = offsets.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (offsets[mid] <= index) lo = mid; else hi = mid - 1; } return lo + 1; };
    for (const match of text.matchAll(/(?<=^ {4}|, )((?:y|s|p)_\d+|token_[a-z]+): */gm)) {
      const id = match[1], from = match.index + match[0].length, open = text[from];
      const entry = found.get(id) ?? { file: rel, ranges: [], shared: false };
      found.set(id, entry);
      if (open !== '{' && open !== '[') { entry.shared = entry.ranges.length === 0; continue; }
      let depth = 0, end = from;
      for (; end < text.length; end++) {
        const char = text[end];
        if (char === '{' || char === '[' || char === '(') depth++;
        else if (char === '}' || char === ']' || char === ')') { depth--; if (depth === 0) break; }
      }
      entry.shared = false;
      entry.ranges.push([lineAt(match.index), lineAt(end)]);
    }
  }
  return found;
}

// ── テスト ──

const TEST_DIRS = [
  ['packages/game-core/tests', /\.test\.mjs$/],
  ['services/room-server/tests', /\.test\.ts$/],
  ['tests', /\.test\.mjs$/],
  ['e2e', /\.spec\.(mjs|ts)$/],
];

/**
 * テストの名前と、その本文に出てくるカードID。
 * @returns {{ file: string, line: number, title: string, ids: Set<string> }[]}
 */
export function loadTests() {
  const tests = [];
  for (const [dir, pattern] of TEST_DIRS) {
    let names;
    try { names = readdirSync(path.join(root, dir)); } catch { continue; }
    for (const name of names.filter(name => pattern.test(name))) {
      const rel = `${dir}/${name}`, text = read(rel);
      const starts = [...text.matchAll(/(?:^|[\s;)])(?:test|it|historyTest)(?:\.only|\.skip)?\(\s*(['"`])((?:\\.|(?!\1).)*)\1/gm)];
      starts.forEach((match, i) => {
        const body = text.slice(match.index, starts[i + 1]?.index ?? text.length);
        tests.push({
          file: rel,
          line: text.slice(0, match.index).split('\n').length + (match[0].startsWith('\n') ? 1 : 0),
          // `${id}: …` のように for で回すテストは、その行の for に並べたIDを名前に含める。
          title: match[2].includes('${') ? `${match[2]} [${(text.slice(text.lastIndexOf('\n', match.index) + 1, match.index + 1).match(CARD_ID) ?? []).join(' ')}]` : match[2],
          ids: new Set(body.match(CARD_ID) ?? []),
        });
      });
    }
  }
  return tests;
}

/** テスト名でそのカードを名指ししているか（IDか、フルーツ違いでない名前）。 */
export function namesCard(title, card) {
  if (hasId(title, card.id) || inRange(title, card.id)) return true;
  // IDで名指ししているテストは、同じ名前の別のカードのことではない。
  return !(title.match(CARD_ID) ?? []).length && mentions(title, card);
}

/** 「s_0〜s_5」「s_28-s_31」のような範囲の名指し。 */
function inRange(title, id) {
  const [, kind, number] = id.match(/^([ysp])_(\d+)$/) ?? [];
  if (!kind) return false;
  // eslint-disable-next-line security/detect-non-literal-regexp -- kind は y・s・p のどれか
  for (const [, from, to] of title.matchAll(new RegExp(`\\b${kind}_(\\d+)\\s*[〜~～-]\\s*${kind}_(\\d+)\\b`, 'g'))) {
    if (Number(number) >= Number(from) && Number(number) <= Number(to)) return true;
  }
  return false;
}
