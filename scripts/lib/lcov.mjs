// lcov（node --test の網羅率出力）の読み書きと、複数のテストの結果の合算。
// 同じソースを別々のテストが実行していれば、行・分岐・関数はどれかで通っていれば通ったと数える。
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

/** @typedef {{ lines: Map<number, number>, branches: Map<string, number>, functions: Map<string, { line: number, hits: number }> }} FileCoverage */

/** lcovの文字列を、ファイルの絶対パスごとの網羅情報にする。SFが相対パスなら `base` から解決する。 */
export function parseLcov(text, base) {
  /** @type {Map<string, FileCoverage>} */
  const files = new Map();
  let current = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('SF:')) {
      const file = path.resolve(base, line.slice(3));
      current = files.get(file) ?? { lines: new Map(), branches: new Map(), functions: new Map() };
      files.set(file, current);
    } else if (!current) continue;
    else if (line.startsWith('DA:')) {
      const [no, hits] = line.slice(3).split(',').map(Number);
      current.lines.set(no, (current.lines.get(no) ?? 0) + hits);
    } else if (line.startsWith('BRDA:')) {
      const [no, block, branch, taken] = line.slice(5).split(',');
      const key = `${no},${block},${branch}`;
      current.branches.set(key, (current.branches.get(key) ?? 0) + (taken === '-' ? 0 : Number(taken)));
    } else if (line.startsWith('FN:')) {
      const [no, ...name] = line.slice(3).split(',');
      const key = `${no},${name.join(',')}`;
      if (!current.functions.has(key)) current.functions.set(key, { line: Number(no), hits: 0 });
    } else if (line.startsWith('FNDA:')) {
      const [hits, ...name] = line.slice(5).split(',');
      // FNDAは名前だけなので、同じ名前の関数（無名関数など）は行の近いものではなく全部に足す。
      for (const [key, fn] of current.functions) if (key.slice(key.indexOf(',') + 1) === name.join(',')) fn.hits += Number(hits);
    } else if (line === 'end_of_record') current = null;
  }
  return files;
}

/** 複数のlcovの結果を1つにまとめる。 */
export function mergeCoverage(...maps) {
  /** @type {Map<string, FileCoverage>} */
  const merged = new Map();
  for (const map of maps) for (const [file, cov] of map) {
    const into = merged.get(file) ?? { lines: new Map(), branches: new Map(), functions: new Map() };
    merged.set(file, into);
    for (const [no, hits] of cov.lines) into.lines.set(no, (into.lines.get(no) ?? 0) + hits);
    for (const [key, hits] of cov.branches) into.branches.set(key, (into.branches.get(key) ?? 0) + hits);
    for (const [key, fn] of cov.functions) {
      const had = into.functions.get(key);
      into.functions.set(key, { line: fn.line, hits: (had?.hits ?? 0) + fn.hits });
    }
  }
  return merged;
}

/** まとめた結果をlcovに戻す（エディタの拡張機能などで行ごとに見る用）。 */
export function formatLcov(map, root) {
  const out = [];
  for (const [file, cov] of [...map].sort(([a], [b]) => a.localeCompare(b))) {
    out.push(`SF:${path.relative(root, file)}`);
    for (const [key, fn] of cov.functions) out.push(`FN:${key}`, `FNDA:${fn.hits},${key.slice(key.indexOf(',') + 1)}`);
    out.push(`FNF:${cov.functions.size}`, `FNH:${[...cov.functions.values()].filter(fn => fn.hits > 0).length}`);
    for (const [key, hits] of cov.branches) out.push(`BRDA:${key},${hits}`);
    out.push(`BRF:${cov.branches.size}`, `BRH:${[...cov.branches.values()].filter(hits => hits > 0).length}`);
    for (const [no, hits] of [...cov.lines].sort(([a], [b]) => a - b)) out.push(`DA:${no},${hits}`);
    out.push(`LF:${cov.lines.size}`, `LH:${[...cov.lines.values()].filter(hits => hits > 0).length}`, 'end_of_record');
  }
  return out.join('\n') + '\n';
}

/** 行・分岐・関数の数と通った数。 */
export function totals(covs) {
  const sum = { lines: [0, 0], branches: [0, 0], functions: [0, 0] };
  for (const cov of covs) {
    for (const kind of ['lines', 'branches', 'functions']) {
      const values = [...cov[kind].values()].map(v => typeof v === 'number' ? v : v.hits);
      sum[kind][0] += values.filter(hits => hits > 0).length;
      sum[kind][1] += values.length;
    }
  }
  return sum;
}
export const percent = ([hit, all]) => all ? (100 * hit) / all : 100;

/** 通っていない行を「12-15 20」のように縮める。 */
export function uncoveredRanges(cov) {
  const missed = [...cov.lines].filter(([, hits]) => hits === 0).map(([no]) => no).sort((a, b) => a - b);
  const ranges = [];
  for (const no of missed) {
    const last = ranges.at(-1);
    if (last && no === last[1] + 1) last[1] = no;
    else ranges.push([no, no]);
  }
  return ranges.map(([a, b]) => a === b ? `${a}` : `${a}-${b}`);
}

/** ディレクトリ以下の .ts（型定義・テストを除く）。 */
export function sourceFiles(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) found.push(...sourceFiles(file));
    else if (/\.tsx?$/.test(name) && !/\.d\.ts$|\.test\.tsx?$/.test(name)) found.push(file);
  }
  return found;
}

/** 型だけのファイル（実行時に読み込まれないので網羅率の対象外）。 */
export function typeOnly(file) {
  const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  let depth = 0;
  for (const line of code.split('\n')) {
    const trimmed = line.trim();
    if (depth === 0 && trimmed && !/^(export\s+)?(declare\s+)?(interface|type)\s|^import\s+type\s|^export\s+type\s|^[}\])]/.test(trimmed)) return false;
    for (const char of trimmed) depth += char === '{' || char === '(' ? 1 : char === '}' || char === ')' ? -1 : 0;
  }
  return true;
}
