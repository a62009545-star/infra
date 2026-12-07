// Excel-style formula engine.
//
// Syntax follows Excel tables (structured references):
//   [Column]   the whole column (a range) inside aggregate functions such as SUM / COUNTIF,
//              or the current row's value elsewhere in a calculated column
//   [@Column]  always the current row's value
// Dates behave like Excel serial numbers (days since 1899-12-30), so
// ([Up Time]-[Actual Incident Time])*24 gives hours.
import { isBlank, parseDate, parseDuration } from './parse';

export class FormulaError {
  constructor(public code: '#VALUE!' | '#DIV/0!' | '#NAME?' | '#REF!' | '#N/A' | '#NUM!') {}
  toString() {
    return this.code;
  }
}
export class FormulaSyntaxError extends Error {}

export type Scalar = number | string | boolean | null | FormulaError;
export type FValue = Scalar | Scalar[];

// ---------------------------------------------------------------- tokenizer
type Tok =
  | { t: 'num'; v: number }
  | { t: 'str'; v: string }
  | { t: 'ref'; v: string; at: boolean }
  | { t: 'id'; v: string }
  | { t: 'op'; v: string }
  | { t: 'eof' };

function tokenize(src: string): Tok[] {
  const s = src.trim().replace(/^=/, '');
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      const m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i);
      if (!m) throw new FormulaSyntaxError(`Unexpected "${c}"`);
      out.push({ t: 'num', v: parseFloat(m[0]) });
      i += m[0].length;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      let str = '';
      for (;;) {
        if (j >= s.length) throw new FormulaSyntaxError('Unterminated text: missing closing "');
        if (s[j] === '"') {
          if (s[j + 1] === '"') {
            str += '"';
            j += 2;
            continue;
          }
          break;
        }
        str += s[j++];
      }
      out.push({ t: 'str', v: str });
      i = j + 1;
      continue;
    }
    if (c === '[') {
      let j = i + 1;
      let at = false;
      if (s[j] === '@') {
        at = true;
        j++;
      }
      let name: string;
      if (s[j] === '[') {
        // [@[Column Name]]
        const end = s.indexOf(']]', j);
        if (end < 0) throw new FormulaSyntaxError('Missing "]]" in column reference');
        name = s.slice(j + 1, end);
        i = end + 2;
      } else {
        const end = s.indexOf(']', j);
        if (end < 0) throw new FormulaSyntaxError('Missing "]" in column reference');
        name = s.slice(j, end);
        i = end + 1;
      }
      if (!name.trim()) throw new FormulaSyntaxError('Empty column reference []');
      out.push({ t: 'ref', v: name.trim(), at });
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = s.slice(i).match(/^[A-Za-z_][A-Za-z0-9_.]*/)!;
      out.push({ t: 'id', v: m[0].toUpperCase() });
      i += m[0].length;
      continue;
    }
    const two = s.slice(i, i + 2);
    if (['<>', '<=', '>='].includes(two)) {
      out.push({ t: 'op', v: two });
      i += 2;
      continue;
    }
    if ('+-*/^&=<>%(),;'.includes(c)) {
      out.push({ t: 'op', v: c === ';' ? ',' : c });
      i++;
      continue;
    }
    throw new FormulaSyntaxError(`Unexpected character "${c}"`);
  }
  out.push({ t: 'eof' });
  return out;
}

// ---------------------------------------------------------------- parser
export type Node =
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'bool'; v: boolean }
  | { k: 'ref'; name: string; at: boolean }
  | { k: 'call'; name: string; args: Node[] }
  | { k: 'bin'; op: string; l: Node; r: Node }
  | { k: 'neg'; e: Node }
  | { k: 'pct'; e: Node };

export function parseFormula(src: string): Node {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => {
    const t = toks[p];
    return t.t === 'op' && t.v === v;
  };
  const expect = (v: string) => {
    if (!isOp(v)) throw new FormulaSyntaxError(`Expected "${v}"`);
    p++;
  };
  const levels = [['=', '<>', '<', '>', '<=', '>='], ['&'], ['+', '-'], ['*', '/'], ['^']];
  const parseLevel = (lvl: number): Node => {
    if (lvl >= levels.length) return parseUnary();
    let left = parseLevel(lvl + 1);
    for (;;) {
      const t = peek();
      if (t.t === 'op' && levels[lvl].includes(t.v)) {
        p++;
        left = { k: 'bin', op: t.v, l: left, r: parseLevel(lvl + 1) };
      } else return left;
    }
  };
  const parseUnary = (): Node => {
    if (isOp('-')) {
      p++;
      return { k: 'neg', e: parseUnary() };
    }
    if (isOp('+')) {
      p++;
      return parseUnary();
    }
    let e = parsePrimary();
    while (isOp('%')) {
      p++;
      e = { k: 'pct', e };
    }
    return e;
  };
  const parsePrimary = (): Node => {
    const t = peek();
    p++;
    switch (t.t) {
      case 'num':
        return { k: 'num', v: t.v };
      case 'str':
        return { k: 'str', v: t.v };
      case 'ref':
        return { k: 'ref', name: t.v, at: t.at };
      case 'id': {
        if (isOp('(')) {
          p++;
          const args: Node[] = [];
          if (!isOp(')')) {
            for (;;) {
              args.push(parseLevel(0));
              if (isOp(',')) {
                p++;
                continue;
              }
              break;
            }
          }
          expect(')');
          return { k: 'call', name: t.v, args };
        }
        if (t.v === 'TRUE' || t.v === 'FALSE') return { k: 'bool', v: t.v === 'TRUE' };
        throw new FormulaSyntaxError(`Unknown name "${t.v}" – wrap column names in [ ]`);
      }
      case 'op':
        if (t.v === '(') {
          const e = parseLevel(0);
          expect(')');
          return e;
        }
        throw new FormulaSyntaxError(`Unexpected "${t.v}"`);
      default:
        throw new FormulaSyntaxError('Formula is incomplete');
    }
  };
  if (toks.length === 1) throw new FormulaSyntaxError('Formula is empty');
  const node = parseLevel(0);
  if (peek().t !== 'eof') throw new FormulaSyntaxError('Unexpected text after the end of the formula');
  validate(node);
  return node;
}

function validate(n: Node) {
  if (n.k === 'call') {
    const f = FUNCS[n.name];
    if (!f) throw new FormulaSyntaxError(`Unknown function ${n.name}()`);
    if (n.args.length < f.min || n.args.length > f.max) {
      throw new FormulaSyntaxError(`${n.name}() takes ${f.min === f.max ? f.min : `${f.min}–${f.max === Infinity ? 'many' : f.max}`} argument(s)`);
    }
    n.args.forEach(validate);
  } else if (n.k === 'bin') {
    validate(n.l);
    validate(n.r);
  } else if (n.k === 'neg' || n.k === 'pct') validate(n.e);
}

export function referencedColumns(n: Node, out = new Set<string>()): Set<string> {
  if (n.k === 'ref') out.add(n.name);
  else if (n.k === 'call') n.args.forEach((a) => referencedColumns(a, out));
  else if (n.k === 'bin') {
    referencedColumns(n.l, out);
    referencedColumns(n.r, out);
  } else if (n.k === 'neg' || n.k === 'pct') referencedColumns(n.e, out);
  return out;
}

// ---------------------------------------------------------------- coercion
export const isErr = (v: unknown): v is FormulaError => v instanceof FormulaError;
const VALUE = () => new FormulaError('#VALUE!');

export function msToSerial(ms: number) {
  return ms / 86400000 + 25569;
}
export function serialToMs(serial: number) {
  return Math.round((serial - 25569) * 86400000);
}

/** Text → number the way Excel does in arithmetic (numbers, dates, times). */
export function textToNumber(s: string): number | null {
  const t = s.trim().replace(/,/g, '');
  if (t === '') return null;
  if (/^[-+]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?%?$/i.test(t)) return t.endsWith('%') ? parseFloat(t) / 100 : parseFloat(t);
  if (/^\d{1,3}:\d{1,2}(:\d{1,2})?$/.test(t)) return (parseDuration(t) ?? 0) / 24; // time of day / elapsed → fraction of day
  const d = parseDate(t);
  return d === null ? null : msToSerial(d);
}

export function toNum(v: Scalar): number | FormulaError {
  if (isErr(v)) return v;
  if (v === null) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = textToNumber(v);
  return n === null ? VALUE() : n;
}
export function toText(v: Scalar): string {
  if (v === null) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return fmtNumber(v);
  if (isErr(v)) return v.code;
  return v;
}
export function fmtNumber(n: number) {
  if (!isFinite(n)) return '#NUM!';
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toPrecision(12)));
}
function toBool(v: Scalar): boolean | FormulaError {
  if (isErr(v)) return v;
  if (v === null) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const u = v.trim().toUpperCase();
  if (u === 'TRUE') return true;
  if (u === 'FALSE') return false;
  return VALUE();
}

function compare(a: Scalar, b: Scalar): number {
  // blanks compare as "" or 0
  if (a === null) a = typeof b === 'number' ? 0 : typeof b === 'boolean' ? false : '';
  if (b === null) b = typeof a === 'number' ? 0 : typeof a === 'boolean' ? false : '';
  // pragmatic: number vs numeric/date text compares numerically
  if (typeof a === 'number' && typeof b === 'string') {
    const n = textToNumber(b);
    if (n !== null) b = n;
  } else if (typeof b === 'number' && typeof a === 'string') {
    const n = textToNumber(a);
    if (n !== null) a = n;
  }
  const rank = (x: Scalar) => (typeof x === 'number' ? 0 : typeof x === 'string' ? 1 : 2);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (typeof a === 'string') return a.toLowerCase().localeCompare((b as string).toLowerCase());
  return (a as number) - (b as number) || 0;
}

// ---------------------------------------------------------------- criteria (COUNTIF etc.)
export type Criteria = (v: Scalar) => boolean;

function wildcardRe(s: string) {
  let re = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '~' && i + 1 < s.length) re += s[++i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    else if (c === '*') re += '.*';
    else if (c === '?') re += '.';
    else re += c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`, 'is');
}

/** Normalized equality key shared by the criteria matcher and the COUNTIFS index. */
export function eqKey(v: Scalar): string {
  if (v === null) return 's:';
  if (typeof v === 'number') return `n:${v}`;
  if (typeof v === 'boolean') return `b:${v}`;
  if (isErr(v)) return `e:${v.code}`;
  const n = textToNumber(v);
  return n !== null ? `n:${n}` : `s:${v.trim().toLowerCase()}`;
}

export function plainCriteria(c: Scalar): boolean {
  if (typeof c !== 'string') return true;
  return !/^(<>|>=|<=|=|>|<)/.test(c) && !/[*?~]/.test(c) && c !== '';
}

export function makeCriteria(c: Scalar): Criteria {
  if (isErr(c)) return () => false;
  if (typeof c !== 'string') {
    const k = eqKey(c);
    return (v) => eqKey(v) === k;
  }
  const m = c.match(/^(<>|>=|<=|=|>|<)?(.*)$/s)!;
  const op = m[1] ?? '';
  const rest = m[2];
  if (rest === '') {
    if (op === '<>') return (v) => !(v === null || v === '');
    return (v) => v === null || v === '';
  }
  const restNum = textToNumber(rest);
  if (op === '' || op === '=' || op === '<>') {
    let eq: Criteria;
    if (/[*?~]/.test(rest)) {
      const re = wildcardRe(rest);
      eq = (v) => typeof v === 'string' && re.test(v);
    } else {
      const k = eqKey(rest);
      eq = (v) => eqKey(v) === k;
    }
    return op === '<>' ? (v) => !eq(v) : eq;
  }
  return (v) => {
    if (v === null || isErr(v)) return false;
    let cmp: number;
    if (restNum !== null) {
      const n = typeof v === 'number' ? v : typeof v === 'string' ? textToNumber(v) : null;
      if (n === null) return false;
      cmp = n - restNum;
    } else {
      if (typeof v !== 'string') return false;
      cmp = v.toLowerCase().localeCompare(rest.toLowerCase());
    }
    return op === '>' ? cmp > 0 : op === '<' ? cmp < 0 : op === '>=' ? cmp >= 0 : cmp <= 0;
  };
}

// ---------------------------------------------------------------- evaluation context
export interface EvalContext {
  rowCount: number;
  row: number | null; // null = aggregate (formula sheet) mode
  /** Entire column values, or undefined if the name is unknown. */
  column(name: string): Scalar[] | undefined;
  cache: Map<string, unknown>;
}

type Mode = 'value' | 'range';

interface FuncDef {
  min: number;
  max: number;
  kind: 'scalar' | 'agg' | 'ifs' | 'lazy';
  /** for 'ifs' functions: which arg indexes are ranges */
  isRange?: (i: number, argc: number) => boolean;
  fn: (args: FValue[], ctx: EvalContext, nodes: Node[], mode: Mode) => FValue;
}

const flat = (args: FValue[]): Scalar[] => args.flatMap((a) => (Array.isArray(a) ? a : [a]));

/** Numbers for aggregates: from ranges only real numbers count (Excel ignores text); direct args are coerced. */
function aggNumbers(args: FValue[]): number[] | FormulaError {
  const out: number[] = [];
  for (const a of args) {
    if (Array.isArray(a)) {
      for (const v of a) {
        if (isErr(v)) return v;
        if (typeof v === 'number') out.push(v);
        else if (typeof v === 'string') {
          // uploaded numeric-looking text (e.g. "12.5") is treated as a number; dates/text are ignored
          if (/^\s*-?\d+(\.\d+)?\s*$/.test(v)) out.push(parseFloat(v));
        }
      }
    } else {
      if (a === null) continue;
      const n = toNum(a);
      if (isErr(n)) return n;
      out.push(n);
    }
  }
  return out;
}

const S = (fn: (...a: Scalar[]) => Scalar, min: number, max = min): FuncDef => ({ min, max, kind: 'scalar', fn: (args) => fn(...(args as Scalar[])) });
const num1 = (f: (n: number) => number) =>
  S((a) => {
    const n = toNum(a);
    if (isErr(n)) return n;
    const r = f(n);
    return isFinite(r) ? r : new FormulaError('#NUM!');
  }, 1);
const agg = (f: (ns: number[]) => Scalar): FuncDef => ({
  min: 1,
  max: Infinity,
  kind: 'agg',
  fn: (args) => {
    const ns = aggNumbers(args);
    return isErr(ns) ? ns : f(ns);
  },
});
const txt1 = (f: (s: string) => Scalar) => S((a) => (isErr(a) ? a : f(toText(a))), 1);
function dateOf(v: Scalar): number | FormulaError {
  // returns naive ms
  if (isErr(v)) return v;
  if (v === null) return VALUE();
  if (typeof v === 'number') return serialToMs(v);
  if (typeof v === 'string') {
    const d = parseDate(v);
    if (d !== null) return d;
    const n = textToNumber(v);
    return n === null ? VALUE() : serialToMs(n);
  }
  return VALUE();
}
const datePart = (f: (d: Date) => number) =>
  S((a) => {
    const ms = dateOf(a);
    return isErr(ms) ? ms : f(new Date(ms));
  }, 1);

function median(ns: number[]) {
  if (!ns.length) return new FormulaError('#NUM!');
  const s = [...ns].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// ---- *IFS: (range, criteria) pairs, with a hash index for plain equality criteria
interface IfsSpec {
  pairs: { node: Node; range: FValue; crit: FValue }[];
  value?: { node: Node; range: FValue };
}
function ifsCore(ctx: EvalContext, spec: IfsSpec): { count: number; nums: number[] } | FormulaError {
  const ranges: Scalar[][] = [];
  const crits: Scalar[] = [];
  for (const p of spec.pairs) {
    if (!Array.isArray(p.range)) return VALUE();
    if (Array.isArray(p.crit)) return VALUE();
    if (isErr(p.crit)) return p.crit;
    ranges.push(p.range);
    crits.push(p.crit);
  }
  const values = spec.value ? spec.value.range : null;
  if (values !== null && !Array.isArray(values)) return VALUE();
  const n = ranges[0]?.length ?? 0;
  if (ranges.some((r) => r.length !== n) || (values && values.length !== n)) return VALUE();
  const pushNum = (arr: number[], v: Scalar) => {
    if (typeof v === 'number') arr.push(v);
    else if (typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v)) arr.push(parseFloat(v));
  };

  const rangeNodes = spec.pairs.map((p) => p.node);
  const valueNode = spec.value?.node ?? null;
  const plainRefs = rangeNodes.every((nd) => nd.k === 'ref' && !nd.at) && (!valueNode || (valueNode.k === 'ref' && !valueNode.at));
  if (plainRefs && crits.every(plainCriteria)) {
    const key = `ifs|${rangeNodes.map((r) => (r as { name: string }).name).join('\u0001')}|${valueNode ? (valueNode as { name: string }).name : ''}`;
    let index = ctx.cache.get(key) as Map<string, { count: number; nums: number[] }> | undefined;
    if (!index) {
      index = new Map();
      for (let r = 0; r < n; r++) {
        const k = ranges.map((rg) => eqKey(rg[r])).join('\u0001');
        let e = index.get(k);
        if (!e) index.set(k, (e = { count: 0, nums: [] }));
        e.count++;
        if (values) pushNum(e.nums, values[r]);
      }
      ctx.cache.set(key, index);
    }
    return index.get(crits.map(eqKey).join('\u0001')) ?? { count: 0, nums: [] };
  }

  const matchers = crits.map(makeCriteria);
  let count = 0;
  const nums: number[] = [];
  for (let r = 0; r < n; r++) {
    let ok = true;
    for (let j = 0; j < ranges.length; j++) {
      if (!matchers[j](ranges[j][r])) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    count++;
    if (values) pushNum(nums, values[r]);
  }
  return { count, nums };
}
/** COUNTIFS-style: (r1,c1,r2,c2,...) starting at `start`. */
function pairsFrom(args: FValue[], nodes: Node[], start: number) {
  const pairs: IfsSpec['pairs'] = [];
  for (let i = start; i + 1 < args.length; i += 2) pairs.push({ node: nodes[i], range: args[i], crit: args[i + 1] });
  return pairs;
}
/** SUMIF-style: (range, criteria, [value_range]) */
function ifSpec(args: FValue[], nodes: Node[]): IfsSpec {
  const vi = args.length === 3 ? 2 : 0;
  return { pairs: [{ node: nodes[0], range: args[0], crit: args[1] }], value: { node: nodes[vi], range: args[vi] } };
}
/** SUMIFS-style: (value_range, r1, c1, ...) */
function ifsSpec(args: FValue[], nodes: Node[]): IfsSpec {
  return { pairs: pairsFrom(args, nodes, 1), value: { node: nodes[0], range: args[0] } };
}
const maxOf = (ns: number[]) => ns.reduce((m, x) => (x > m ? x : m), -Infinity);
const minOf = (ns: number[]) => ns.reduce((m, x) => (x < m ? x : m), Infinity);
const sum = (ns: number[]) => ns.reduce((x, y) => x + y, 0);
const avg = (ns: number[]): Scalar => (ns.length ? sum(ns) / ns.length : new FormulaError('#DIV/0!'));
const pairsRange = (start: number) => (i: number) => i >= start && (i - start) % 2 === 0;

export const FUNCS: Record<string, FuncDef> = {
  // logical
  IF: {
    min: 2,
    max: 3,
    kind: 'scalar',
    fn: ([c, a, b]) => {
      const t = toBool(c as Scalar);
      if (isErr(t)) return t;
      return t ? (a as Scalar) : b === undefined ? false : (b as Scalar);
    },
  },
  IFS: {
    min: 2,
    max: Infinity,
    kind: 'scalar',
    fn: (args) => {
      for (let i = 0; i + 1 < args.length; i += 2) {
        const t = toBool(args[i] as Scalar);
        if (isErr(t)) return t;
        if (t) return args[i + 1] as Scalar;
      }
      return new FormulaError('#N/A');
    },
  },
  SWITCH: {
    min: 3,
    max: Infinity,
    kind: 'scalar',
    fn: (args) => {
      const [v, ...rest] = args as Scalar[];
      for (let i = 0; i + 1 < rest.length; i += 2) if (compare(v, rest[i]) === 0) return rest[i + 1];
      return rest.length % 2 ? rest[rest.length - 1] : new FormulaError('#N/A');
    },
  },
  AND: { min: 1, max: Infinity, kind: 'agg', fn: (args) => { for (const v of flat(args)) { const b = toBool(v); if (isErr(b)) return b; if (!b) return false; } return true; } },
  OR: { min: 1, max: Infinity, kind: 'agg', fn: (args) => { for (const v of flat(args)) { const b = toBool(v); if (isErr(b)) return b; if (b) return true; } return false; } },
  NOT: S((a) => { const b = toBool(a); return isErr(b) ? b : !b; }, 1),
  IFERROR: { min: 2, max: 2, kind: 'lazy', fn: () => null },
  IFNA: { min: 2, max: 2, kind: 'lazy', fn: () => null },
  ISBLANK: S((a) => a === null || a === '', 1),
  ISNUMBER: S((a) => typeof a === 'number', 1),
  ISTEXT: S((a) => typeof a === 'string', 1),
  ISERROR: S((a) => isErr(a), 1),
  // math
  ROUND: S((a, d) => { const n = toNum(a); const k = toNum(d ?? 0); if (isErr(n)) return n; if (isErr(k)) return k; const f = 10 ** k; return Math.sign(n) * Math.round(Math.abs(n) * f) / f; }, 1, 2),
  ROUNDUP: S((a, d) => { const n = toNum(a); const k = toNum(d ?? 0); if (isErr(n)) return n; if (isErr(k)) return k; const f = 10 ** k; return Math.sign(n) * Math.ceil(Math.abs(n) * f - 1e-9) / f; }, 1, 2),
  ROUNDDOWN: S((a, d) => { const n = toNum(a); const k = toNum(d ?? 0); if (isErr(n)) return n; if (isErr(k)) return k; const f = 10 ** k; return Math.sign(n) * Math.floor(Math.abs(n) * f + 1e-9) / f; }, 1, 2),
  INT: num1(Math.floor),
  ABS: num1(Math.abs),
  SQRT: num1((n) => (n < 0 ? NaN : Math.sqrt(n))),
  MOD: S((a, b) => { const x = toNum(a); const y = toNum(b); if (isErr(x)) return x; if (isErr(y)) return y; if (y === 0) return new FormulaError('#DIV/0!'); return x - y * Math.floor(x / y); }, 2),
  POWER: S((a, b) => { const x = toNum(a); const y = toNum(b); if (isErr(x)) return x; if (isErr(y)) return y; return x ** y; }, 2),
  // aggregates
  SUM: agg((ns) => ns.reduce((a, b) => a + b, 0)),
  AVERAGE: agg((ns) => (ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : new FormulaError('#DIV/0!'))),
  MIN: agg((ns) => (ns.length ? minOf(ns) : 0)),
  MAX: agg((ns) => (ns.length ? maxOf(ns) : 0)),
  MEDIAN: agg(median),
  STDEV: agg((ns) => { if (ns.length < 2) return new FormulaError('#DIV/0!'); const m = ns.reduce((a, b) => a + b, 0) / ns.length; return Math.sqrt(ns.reduce((a, b) => a + (b - m) ** 2, 0) / (ns.length - 1)); }),
  PERCENTILE: { min: 2, max: 2, kind: 'agg', fn: ([r, k]) => { const ns = aggNumbers([r]); if (isErr(ns)) return ns; const q = toNum(Array.isArray(k) ? k[0] : k); if (isErr(q)) return q; if (!ns.length || q < 0 || q > 1) return new FormulaError('#NUM!'); const s = [...ns].sort((a, b) => a - b); const pos = (s.length - 1) * q; const lo = Math.floor(pos); return s[lo] + (s[Math.ceil(pos)] - s[lo]) * (pos - lo); } },
  COUNT: { min: 1, max: Infinity, kind: 'agg', fn: (args) => flat(args).filter((v) => typeof v === 'number').length },
  COUNTA: { min: 1, max: Infinity, kind: 'agg', fn: (args) => flat(args).filter((v) => v !== null && v !== '').length },
  COUNTBLANK: { min: 1, max: 1, kind: 'agg', fn: (args) => flat(args).filter((v) => v === null || v === '').length },
  COUNTUNIQUE: { min: 1, max: Infinity, kind: 'agg', fn: (args) => new Set(flat(args).filter((v) => v !== null && v !== '').map(eqKey)).size },
  SUMPRODUCT: { min: 1, max: Infinity, kind: 'agg', fn: (args) => { const arrs = args.map((a) => (Array.isArray(a) ? a : [a])); const n = arrs[0].length; if (arrs.some((a) => a.length !== n)) return VALUE(); let s = 0; for (let i = 0; i < n; i++) { let p = 1; for (const a of arrs) { const v = a[i]; p *= typeof v === 'number' ? v : typeof v === 'boolean' ? +v : 0; } s += p; } return s; } },
  COUNTIF: { min: 2, max: 2, kind: 'ifs', isRange: (i) => i === 0, fn: (args, ctx, nodes) => { const r = ifsCore(ctx, { pairs: pairsFrom(args, nodes, 0) }); return isErr(r) ? r : r.count; } },
  COUNTIFS: { min: 2, max: Infinity, kind: 'ifs', isRange: pairsRange(0), fn: (args, ctx, nodes) => { if (args.length % 2) return VALUE(); const r = ifsCore(ctx, { pairs: pairsFrom(args, nodes, 0) }); return isErr(r) ? r : r.count; } },
  SUMIF: { min: 2, max: 3, kind: 'ifs', isRange: (i) => i === 0 || i === 2, fn: (args, ctx, nodes) => { const r = ifsCore(ctx, ifSpec(args, nodes)); return isErr(r) ? r : sum(r.nums); } },
  SUMIFS: { min: 3, max: Infinity, kind: 'ifs', isRange: (i) => i === 0 || pairsRange(1)(i), fn: (args, ctx, nodes) => { if (args.length % 2 === 0) return VALUE(); const r = ifsCore(ctx, ifsSpec(args, nodes)); return isErr(r) ? r : sum(r.nums); } },
  AVERAGEIF: { min: 2, max: 3, kind: 'ifs', isRange: (i) => i === 0 || i === 2, fn: (args, ctx, nodes) => { const r = ifsCore(ctx, ifSpec(args, nodes)); return isErr(r) ? r : avg(r.nums); } },
  AVERAGEIFS: { min: 3, max: Infinity, kind: 'ifs', isRange: (i) => i === 0 || pairsRange(1)(i), fn: (args, ctx, nodes) => { if (args.length % 2 === 0) return VALUE(); const r = ifsCore(ctx, ifsSpec(args, nodes)); return isErr(r) ? r : avg(r.nums); } },
  MAXIFS: { min: 3, max: Infinity, kind: 'ifs', isRange: (i) => i === 0 || pairsRange(1)(i), fn: (args, ctx, nodes) => { const r = ifsCore(ctx, ifsSpec(args, nodes)); return isErr(r) ? r : r.nums.length ? maxOf(r.nums) : 0; } },
  MINIFS: { min: 3, max: Infinity, kind: 'ifs', isRange: (i) => i === 0 || pairsRange(1)(i), fn: (args, ctx, nodes) => { const r = ifsCore(ctx, ifsSpec(args, nodes)); return isErr(r) ? r : r.nums.length ? minOf(r.nums) : 0; } },
  // text
  LEN: txt1((s) => s.length),
  UPPER: txt1((s) => s.toUpperCase()),
  LOWER: txt1((s) => s.toLowerCase()),
  PROPER: txt1((s) => s.toLowerCase().replace(/(^|[^a-z])([a-z])/g, (_m, p, c) => p + c.toUpperCase())),
  TRIM: txt1((s) => s.trim().replace(/ +/g, ' ')),
  LEFT: S((a, n) => { const k = toNum(n ?? 1); return isErr(k) ? k : toText(a).slice(0, Math.max(0, k)); }, 1, 2),
  RIGHT: S((a, n) => { const k = toNum(n ?? 1); if (isErr(k)) return k; const s = toText(a); return k <= 0 ? '' : s.slice(-k); }, 1, 2),
  MID: S((a, st, n) => { const x = toNum(st); const k = toNum(n); if (isErr(x)) return x; if (isErr(k)) return k; if (x < 1) return VALUE(); return toText(a).substr(x - 1, k); }, 3),
  CONCAT: { min: 1, max: Infinity, kind: 'agg', fn: (args) => flat(args).map(toText).join('') },
  CONCATENATE: S((...a) => a.map(toText).join(''), 1, Infinity),
  TEXTJOIN: { min: 3, max: Infinity, kind: 'agg', fn: ([d, ig, ...rest]) => { const skip = toBool(Array.isArray(ig) ? ig[0] : ig); if (isErr(skip)) return skip; return flat(rest).map(toText).filter((s) => !skip || s !== '').join(toText(Array.isArray(d) ? d[0] : d)); } },
  SUBSTITUTE: S((a, f, r) => { const s = toText(a); const find = toText(f); return find ? s.split(find).join(toText(r)) : s; }, 3),
  FIND: S((f, a, st) => { const k = toNum(st ?? 1); if (isErr(k)) return k; const i = toText(a).indexOf(toText(f), k - 1); return i < 0 ? VALUE() : i + 1; }, 2, 3),
  SEARCH: S((f, a, st) => { const k = toNum(st ?? 1); if (isErr(k)) return k; const i = toText(a).toLowerCase().indexOf(toText(f).toLowerCase(), k - 1); return i < 0 ? VALUE() : i + 1; }, 2, 3),
  EXACT: S((a, b) => toText(a) === toText(b), 2),
  VALUE: S((a) => toNum(a), 1),
  TEXT: S((a, f) => formatText(a, toText(f)), 2),
  // date & time (serial numbers)
  DATE: S((y, m, d) => { const a = toNum(y); const b = toNum(m); const c = toNum(d); if (isErr(a)) return a; if (isErr(b)) return b; if (isErr(c)) return c; return msToSerial(Date.UTC(a, b - 1, c)); }, 3),
  DATEVALUE: S((a) => { const ms = dateOf(a); return isErr(ms) ? ms : Math.floor(msToSerial(ms)); }, 1),
  TODAY: S(() => { const n = new Date(); return msToSerial(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())); }, 0),
  NOW: S(() => { const n = new Date(); return msToSerial(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate(), n.getHours(), n.getMinutes(), n.getSeconds())); }, 0),
  YEAR: datePart((d) => d.getUTCFullYear()),
  MONTH: datePart((d) => d.getUTCMonth() + 1),
  DAY: datePart((d) => d.getUTCDate()),
  HOUR: datePart((d) => d.getUTCHours()),
  MINUTE: datePart((d) => d.getUTCMinutes()),
  WEEKDAY: datePart((d) => d.getUTCDay() + 1),
  WEEKNUM: datePart((d) => { const jan1 = Date.UTC(d.getUTCFullYear(), 0, 1); return Math.floor(((d.getTime() - jan1) / 86400000 + new Date(jan1).getUTCDay()) / 7) + 1; }),
  EOMONTH: S((a, k) => { const ms = dateOf(a); const n = toNum(k); if (isErr(ms)) return ms; if (isErr(n)) return n; const d = new Date(ms); return msToSerial(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0)); }, 2),
  EDATE: S((a, k) => { const ms = dateOf(a); const n = toNum(k); if (isErr(ms)) return ms; if (isErr(n)) return n; const d = new Date(ms); return msToSerial(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, d.getUTCDate())); }, 2),
  DAYS: S((e, s) => { const a = dateOf(e); const b = dateOf(s); if (isErr(a)) return a; if (isErr(b)) return b; return Math.floor(msToSerial(a)) - Math.floor(msToSerial(b)); }, 2),
  DATEDIF: S((s, e, u) => { const a = dateOf(s); const b = dateOf(e); if (isErr(a)) return a; if (isErr(b)) return b; if (b < a) return new FormulaError('#NUM!'); const unit = toText(u).toUpperCase(); const da = new Date(a); const db = new Date(b); const months = (db.getUTCFullYear() - da.getUTCFullYear()) * 12 + db.getUTCMonth() - da.getUTCMonth() - (db.getUTCDate() < da.getUTCDate() ? 1 : 0); if (unit === 'D') return Math.floor((b - a) / 86400000); if (unit === 'M') return months; if (unit === 'Y') return Math.floor(months / 12); return VALUE(); }, 3),
  // incident helpers (not in Excel)
  HOURSBETWEEN: S((s, e) => { const a = dateOf(s); const b = dateOf(e); if (isErr(a)) return a; if (isErr(b)) return b; return (b - a) / 3600000; }, 2),
  DURATIONHOURS: S((a) => { if (a === null) return null; if (isErr(a)) return a; const h = parseDuration(typeof a === 'boolean' ? null : a, 'minutes'); return h === null ? VALUE() : h; }, 1),
};

/** Functions that do not exist in Excel (the export falls back to values for these). */
export const NON_EXCEL = new Set(['COUNTUNIQUE', 'HOURSBETWEEN', 'DURATIONHOURS']);

function formatText(v: Scalar, fmt: string): Scalar {
  if (isErr(v)) return v;
  const f = fmt.toLowerCase();
  if (/[ymdh]/.test(f) && !/^0/.test(f)) {
    const ms = dateOf(v);
    if (isErr(ms)) return toText(v);
    const d = new Date(ms);
    const p = (n: number) => String(n).padStart(2, '0');
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return fmt
      .replace(/yyyy/gi, String(d.getUTCFullYear()))
      .replace(/yy/gi, String(d.getUTCFullYear()).slice(2))
      .replace(/mmm/gi, mon[d.getUTCMonth()])
      .replace(/hh/gi, p(d.getUTCHours()))
      .replace(/(h{1,2}:)mm/gi, (m) => m)
      .replace(/:mm/gi, `:${p(d.getUTCMinutes())}`)
      .replace(/mm/gi, p(d.getUTCMonth() + 1))
      .replace(/dd/gi, p(d.getUTCDate()))
      .replace(/ss/gi, p(d.getUTCSeconds()));
  }
  const n = toNum(v);
  if (isErr(n)) return toText(v);
  const pctFmt = f.endsWith('%');
  const dec = (f.split('.')[1] ?? '').replace(/[^0#]/g, '').length;
  const val = pctFmt ? n * 100 : n;
  const s = f.includes(',') ? val.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : val.toFixed(dec);
  return pctFmt ? `${s}%` : s;
}

// ---------------------------------------------------------------- evaluator
function broadcast(args: FValue[], f: (...a: Scalar[]) => Scalar): FValue {
  const arrs = args.filter(Array.isArray) as Scalar[][];
  if (!arrs.length) return f(...(args as Scalar[]));
  const n = arrs[0].length;
  if (arrs.some((a) => a.length !== n)) return VALUE();
  const out: Scalar[] = new Array(n);
  for (let i = 0; i < n; i++) out[i] = f(...args.map((a) => (Array.isArray(a) ? a[i] : a)));
  return out;
}

function arith(op: string, a: Scalar, b: Scalar): Scalar {
  if (op === '&') {
    if (isErr(a)) return a;
    if (isErr(b)) return b;
    return toText(a) + toText(b);
  }
  if (['=', '<>', '<', '>', '<=', '>='].includes(op)) {
    if (isErr(a)) return a;
    if (isErr(b)) return b;
    const c = compare(a, b);
    return op === '=' ? c === 0 : op === '<>' ? c !== 0 : op === '<' ? c < 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : c >= 0;
  }
  const x = toNum(a);
  if (isErr(x)) return x;
  const y = toNum(b);
  if (isErr(y)) return y;
  switch (op) {
    case '+': return x + y;
    case '-': return x - y;
    case '*': return x * y;
    case '/': return y === 0 ? new FormulaError('#DIV/0!') : x / y;
    case '^': { const r = x ** y; return isFinite(r) ? r : new FormulaError('#NUM!'); }
  }
  return VALUE();
}

export function evaluate(node: Node, ctx: EvalContext, mode: Mode = ctx.row === null ? 'range' : 'value'): FValue {
  switch (node.k) {
    case 'num':
      return node.v;
    case 'str':
      return node.v;
    case 'bool':
      return node.v;
    case 'ref': {
      const col = ctx.column(node.name);
      if (!col) return new FormulaError('#REF!');
      if (node.at) return ctx.row === null ? new FormulaError('#REF!') : col[ctx.row] ?? null;
      if (mode === 'range' || ctx.row === null) return col;
      return col[ctx.row] ?? null;
    }
    case 'neg':
      return broadcast([evaluate(node.e, ctx, mode)], (v) => { const n = toNum(v); return isErr(n) ? n : -n; });
    case 'pct':
      return broadcast([evaluate(node.e, ctx, mode)], (v) => { const n = toNum(v); return isErr(n) ? n : n / 100; });
    case 'bin':
      return broadcast([evaluate(node.l, ctx, mode), evaluate(node.r, ctx, mode)], (a, b) => arith(node.op, a, b));
    case 'call': {
      const f = FUNCS[node.name];
      if (!f) return new FormulaError('#NAME?');
      if (f.kind === 'lazy') {
        const v = evaluate(node.args[0], ctx, mode);
        const fallback = () => evaluate(node.args[1], ctx, mode);
        const bad = (x: Scalar) => isErr(x) && (node.name === 'IFERROR' || x.code === '#N/A');
        if (Array.isArray(v)) {
          if (!v.some(bad)) return v;
          const fb = fallback();
          return v.map((x, i) => (bad(x) ? (Array.isArray(fb) ? fb[i] : fb) : x));
        }
        return bad(v) ? fallback() : v;
      }
      if (f.kind === 'agg') return f.fn(node.args.map((a) => evaluate(a, ctx, 'range')), ctx, node.args, mode);
      if (f.kind === 'ifs') return f.fn(node.args.map((a, i) => evaluate(a, ctx, f.isRange!(i, node.args.length) ? 'range' : 'value')), ctx, node.args, mode);
      if (node.name === 'IF' || node.name === 'IFS' || node.name === 'SWITCH') {
        const args = node.args.map((a) => evaluate(a, ctx, mode));
        if (args.some(Array.isArray)) return broadcast(args, (...s) => f.fn(s, ctx, node.args, mode) as Scalar);
        return f.fn(args, ctx, node.args, mode);
      }
      const args = node.args.map((a) => evaluate(a, ctx, mode));
      return broadcast(args, (...s) => f.fn(s, ctx, node.args, mode) as Scalar);
    }
  }
}

/** Value to show in a single cell (arrays collapse to their first element, like implicit intersection). */
export function asScalar(v: FValue): Scalar {
  if (Array.isArray(v)) return v.length === 1 ? v[0] : v.length === 0 ? null : new FormulaError('#VALUE!');
  return v;
}

export function normalizeCell(v: unknown): Scalar {
  if (isBlank(v)) return null;
  if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') return v;
  return String(v);
}

export const FUNCTION_HELP: { name: string; sig: string; desc: string }[] = [
  { name: 'SUM', sig: 'SUM([Column])', desc: 'Total of a numeric column' },
  { name: 'AVERAGE', sig: 'AVERAGE([Column])', desc: 'Mean of numeric values (blanks ignored)' },
  { name: 'COUNT', sig: 'COUNT([Column])', desc: 'Count of numeric cells' },
  { name: 'COUNTA', sig: 'COUNTA([Column])', desc: 'Count of non-blank cells' },
  { name: 'COUNTBLANK', sig: 'COUNTBLANK([Column])', desc: 'Count of blank cells' },
  { name: 'COUNTUNIQUE', sig: 'COUNTUNIQUE([Column])', desc: 'Distinct non-blank values (hub extension)' },
  { name: 'COUNTIF', sig: 'COUNTIF([Circle],"Delhi")', desc: 'Count matching a criterion (">10", "<>Closed", "*fiber*")' },
  { name: 'COUNTIFS', sig: 'COUNTIFS([Circle],"Delhi",[Incident Impact],"SA")', desc: 'Count matching several criteria' },
  { name: 'SUMIF / SUMIFS', sig: 'SUMIFS([Down Link Count],[Circle],"Delhi")', desc: 'Conditional sum' },
  { name: 'AVERAGEIF / AVERAGEIFS', sig: 'AVERAGEIFS([Resolution Hours],[Domain],"RAN")', desc: 'Conditional average' },
  { name: 'MAXIFS / MINIFS', sig: 'MAXIFS([Resolution Hours],[Circle],"Delhi")', desc: 'Conditional max / min' },
  { name: 'MIN / MAX / MEDIAN', sig: 'MEDIAN([Resolution Hours])', desc: 'Statistics' },
  { name: 'STDEV / PERCENTILE', sig: 'PERCENTILE([Resolution Hours],0.9)', desc: 'Spread and percentiles' },
  { name: 'SUMPRODUCT', sig: 'SUMPRODUCT(([Incident Impact]="SA")*1)', desc: 'Array arithmetic' },
  { name: 'IF / IFS / SWITCH', sig: 'IF([@Resolution Hours]>4,"Delayed","OK")', desc: 'Conditional logic' },
  { name: 'AND / OR / NOT', sig: 'AND([@Incident Impact]="SA",[@Status]="Open")', desc: 'Boolean logic' },
  { name: 'IFERROR / ISBLANK', sig: 'IFERROR([@A]/[@B],0)', desc: 'Error and blank handling' },
  { name: 'ROUND / INT / ABS / MOD', sig: 'ROUND([@Resolution Hours],1)', desc: 'Number functions' },
  { name: 'LEFT / RIGHT / MID / LEN', sig: 'LEFT([@Site],3)', desc: 'Text extraction' },
  { name: 'UPPER / LOWER / PROPER / TRIM', sig: 'UPPER([@Circle])', desc: 'Text case and cleanup' },
  { name: 'CONCAT / & / TEXTJOIN', sig: '[@Circle]&" - "&[@Site]', desc: 'Join text' },
  { name: 'FIND / SEARCH / SUBSTITUTE', sig: 'ISNUMBER(SEARCH("fiber",[@Remarks]))', desc: 'Find / replace text' },
  { name: 'TEXT / VALUE', sig: 'TEXT([@Actual Incident Time],"yyyy-mm")', desc: 'Format / convert' },
  { name: 'YEAR / MONTH / DAY / HOUR / WEEKDAY / WEEKNUM', sig: 'MONTH([@Actual Incident Time])', desc: 'Date parts' },
  { name: 'DATE / TODAY / NOW / EOMONTH / EDATE', sig: 'EOMONTH([@Submit Date],0)', desc: 'Dates (serial numbers)' },
  { name: 'DAYS / DATEDIF', sig: 'DATEDIF([@Submit Date],TODAY(),"D")', desc: 'Date differences' },
  { name: 'HOURSBETWEEN', sig: 'HOURSBETWEEN([@Actual Incident Time],[@Up Time])', desc: 'Hours between two date-times (hub extension)' },
  { name: 'DURATIONHOURS', sig: 'DURATIONHOURS([@Holdover Duration])', desc: 'Parse "02:30:00" / "1d 2h" to hours (hub extension)' },
];
