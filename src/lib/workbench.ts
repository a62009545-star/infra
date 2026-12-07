// Spreadsheet model behind the Data Workbench: columns (original, mapped, derived and
// calculated), lazy column arrays, formatting, pivots and Excel export with live formulas.
import * as XLSX from 'xlsx';
import { CANONICAL_FIELDS } from './fields';
import {
  asScalar,
  evaluate,
  FormulaError,
  FormulaSyntaxError,
  FUNCS,
  isErr,
  msToSerial,
  NON_EXCEL,
  normalizeCell,
  parseFormula,
  serialToMs,
  textToNumber,
  fmtNumber,
  type EvalContext,
  type Node,
  type Scalar,
} from './formula';
import { formatDateTime, formatHours } from './parse';
import type { CalcColumn, CellFormat, Incident, PivotAgg, PivotConfig, Settings } from './types';

export type ColumnKind = 'raw' | 'field' | 'derived' | 'calc';

export interface WbColumn {
  name: string;
  kind: ColumnKind;
  get?: (i: Incident) => Scalar;
  calc?: CalcColumn;
  format: CellFormat;
}

const DERIVED: { name: string; get: (i: Incident) => Scalar; format: CellFormat }[] = [
  { name: 'Analysis Date', get: (i) => (i.date === null ? null : formatDateTime(i.date)), format: 'general' },
  { name: 'Analysis Month', get: (i) => i.month, format: 'general' },
  { name: 'Analysis Quarter', get: (i) => i.quarter, format: 'general' },
  { name: 'Analysis Year', get: (i) => i.year, format: 'general' },
  { name: 'Resolution Hours', get: (i) => (i.resHrs === null ? null : Number(i.resHrs.toFixed(4))), format: 'number' },
  { name: 'Uptime Hours', get: (i) => (i.upHrs === null ? null : Number(i.upHrs.toFixed(4))), format: 'number' },
  { name: 'Impact (SA/NSA)', get: (i) => i.impact, format: 'general' },
  { name: 'Status Class', get: (i) => i.statusClass, format: 'general' },
  { name: 'Reopen Count (numeric)', get: (i) => i.reopen, format: 'general' },
  { name: 'Source File', get: (i) => i.sourceFile, format: 'general' },
];

export function buildColumns(rawColumns: string[], settings: Settings): WbColumn[] {
  const out: WbColumn[] = [];
  const taken = new Set<string>();
  const add = (c: WbColumn) => {
    taken.add(c.name.toLowerCase());
    out.push(c);
  };
  for (const name of rawColumns) add({ name, kind: 'raw', get: (i) => normalizeCell(i.data[name]), format: 'general' });
  for (const d of DERIVED) if (!taken.has(d.name.toLowerCase())) add({ name: d.name, kind: 'derived', get: d.get, format: d.format });
  for (const f of CANONICAL_FIELDS) {
    if (!settings.fieldMap[f.key]?.length) continue;
    const key = f.key;
    let name = f.label;
    if (taken.has(name.toLowerCase())) {
      // Same name as an original column: only add a "(mapped)" variant when it resolves differently.
      const cols = settings.fieldMap[key];
      if (cols.length === 1 && cols[0].toLowerCase() === name.toLowerCase()) continue;
      name = `${f.label} (mapped)`;
    }
    if (taken.has(name.toLowerCase())) continue;
    add({ name, kind: 'field', get: (i) => i.v[key] || null, format: 'general' });
  }
  for (const c of settings.workbench.calcColumns) if (!taken.has(c.name.toLowerCase())) add({ name: c.name, kind: 'calc', calc: c, format: c.format });
  return out;
}

/** A table of rows with lazily materialized (and cached) column arrays. */
export class WbTable {
  private arrays = new Map<string, Scalar[]>();
  private computing = new Set<string>();
  readonly byName = new Map<string, WbColumn>();
  readonly calcErrors = new Map<string, string>();
  private formulaCache = new Map<string, unknown>();

  constructor(
    readonly rows: Incident[],
    readonly columns: WbColumn[],
  ) {
    for (const c of columns) this.byName.set(c.name.toLowerCase(), c);
  }

  get rowCount() {
    return this.rows.length;
  }

  column(name: string): Scalar[] | undefined {
    const col = this.byName.get(name.toLowerCase());
    if (!col) return undefined;
    const cached = this.arrays.get(col.name);
    if (cached) return cached;
    if (col.kind === 'calc') {
      if (this.computing.has(col.name)) return undefined; // circular reference → #REF!
      this.computing.add(col.name);
      try {
        const arr = this.computeCalc(col.calc!);
        this.arrays.set(col.name, arr);
        return arr;
      } finally {
        this.computing.delete(col.name);
      }
    }
    const arr = this.rows.map(col.get!);
    this.arrays.set(col.name, arr);
    return arr;
  }

  private computeCalc(c: CalcColumn): Scalar[] {
    let node: Node;
    try {
      node = parseFormula(c.formula);
    } catch (e) {
      this.calcErrors.set(c.name, e instanceof Error ? e.message : String(e));
      return this.rows.map(() => new FormulaError('#NAME?'));
    }
    return evaluateRows(node, this, this.formulaCache);
  }

  /** Aggregate-mode evaluation over the given row indexes (formula sheet). */
  evaluateAggregate(formula: string, indexes: number[] | null): Scalar {
    const node = parseFormula(formula);
    const sub = indexes === null ? this : this.subset(indexes);
    const ctx: EvalContext = { rowCount: sub.rowCount, row: null, column: (n) => sub.column(n), cache: new Map() };
    return asScalar(evaluate(node, ctx));
  }

  subset(indexes: number[]): { rowCount: number; column: (n: string) => Scalar[] | undefined } {
    const memo = new Map<string, Scalar[] | undefined>();
    return {
      rowCount: indexes.length,
      column: (n: string) => {
        const k = n.toLowerCase();
        if (memo.has(k)) return memo.get(k);
        const full = this.column(n);
        const v = full ? indexes.map((i) => full[i]) : undefined;
        memo.set(k, v);
        return v;
      },
    };
  }
}

export function evaluateRows(node: Node, table: { rowCount: number; column: (n: string) => Scalar[] | undefined }, cache = new Map<string, unknown>()): Scalar[] {
  const ctx: EvalContext = { rowCount: table.rowCount, row: 0, column: (n) => table.column(n), cache };
  const out: Scalar[] = new Array(table.rowCount);
  for (let r = 0; r < table.rowCount; r++) {
    ctx.row = r;
    try {
      out[r] = asScalar(evaluate(node, ctx));
    } catch {
      out[r] = new FormulaError('#VALUE!');
    }
  }
  return out;
}

export function checkFormula(formula: string): string | null {
  try {
    parseFormula(formula);
    return null;
  } catch (e) {
    return e instanceof FormulaSyntaxError ? e.message : String(e);
  }
}

// ---------------------------------------------------------------- formatting
export function formatCell(v: Scalar, fmt: CellFormat): string {
  if (v === null) return '';
  if (isErr(v)) return v.code;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (fmt === 'text' || typeof v === 'string') return String(v);
  switch (fmt) {
    case 'number':
      return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case 'integer':
      return Math.round(v).toLocaleString('en-US');
    case 'percent':
      return `${(v * 100).toFixed(1)}%`;
    case 'date':
      return formatDateTime(serialToMs(v), false);
    case 'datetime':
      return formatDateTime(serialToMs(v));
    case 'hours':
      return formatHours(v);
    default:
      return fmtNumber(Math.abs(v) < 1e15 ? Number(v.toFixed(6)) : v);
  }
}

export const FORMAT_OPTIONS: { value: CellFormat; label: string }[] = [
  { value: 'general', label: 'General' },
  { value: 'number', label: 'Number (0.00)' },
  { value: 'integer', label: 'Whole number' },
  { value: 'percent', label: 'Percent' },
  { value: 'date', label: 'Date' },
  { value: 'datetime', label: 'Date & time' },
  { value: 'hours', label: 'Hours (h mm)' },
  { value: 'text', label: 'Text' },
];

/** Sort key: numbers and numeric/date text compare numerically, other text alphabetically, blanks last. */
export function sortKey(v: Scalar): [number, number | string] {
  if (v === null || v === '') return [3, ''];
  if (isErr(v)) return [2, v.code];
  if (typeof v === 'number') return [0, v];
  if (typeof v === 'boolean') return [1, v ? 'TRUE' : 'FALSE'];
  const n = textToNumber(v);
  return n !== null ? [0, n] : [1, v.toLowerCase()];
}

export function toNumberLoose(v: Scalar): number | null {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const t = v.trim();
    return /^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : null;
  }
  return null;
}

// ---------------------------------------------------------------- column filters (AutoFilter)
export type CondOp = 'eq' | 'neq' | 'contains' | 'ncontains' | 'begins' | 'ends' | 'gt' | 'gte' | 'lt' | 'lte' | 'between' | 'blank' | 'nblank';
export interface ColumnFilter {
  values?: string[]; // display values to keep
  cond?: { op: CondOp; a: string; b?: string };
}
export const COND_LABELS: Record<CondOp, string> = {
  eq: 'equals', neq: 'does not equal', contains: 'contains', ncontains: 'does not contain', begins: 'begins with', ends: 'ends with',
  gt: 'greater than', gte: 'greater than or equal', lt: 'less than', lte: 'less than or equal', between: 'between', blank: 'is blank', nblank: 'is not blank',
};

export function makeFilter(f: ColumnFilter, fmt: CellFormat): (v: Scalar) => boolean {
  const set = f.values ? new Set(f.values) : null;
  const c = f.cond;
  return (v) => {
    const shown = formatCell(v, fmt);
    if (set && !set.has(shown)) return false;
    if (!c) return true;
    const s = shown.toLowerCase();
    const a = (c.a ?? '').toLowerCase();
    switch (c.op) {
      case 'blank': return shown === '';
      case 'nblank': return shown !== '';
      case 'eq': return s === a;
      case 'neq': return s !== a;
      case 'contains': return s.includes(a);
      case 'ncontains': return !s.includes(a);
      case 'begins': return s.startsWith(a);
      case 'ends': return s.endsWith(a);
    }
    const n = typeof v === 'number' ? v : typeof v === 'string' ? textToNumber(v) : null;
    const x = textToNumber(c.a ?? '');
    if (n === null || x === null) return false;
    switch (c.op) {
      case 'gt': return n > x;
      case 'gte': return n >= x;
      case 'lt': return n < x;
      case 'lte': return n <= x;
      case 'between': {
        const y = textToNumber(c.b ?? '');
        return y !== null && n >= Math.min(x, y) && n <= Math.max(x, y);
      }
    }
    return true;
  };
}

// ---------------------------------------------------------------- pivot
export const AGG_LABEL: Record<PivotAgg, string> = { count: 'Count', distinct: 'Count distinct', sum: 'Sum', average: 'Average', min: 'Min', max: 'Max' };

interface Acc {
  count: number;
  n: number;
  sum: number;
  min: number;
  max: number;
  set?: Set<string>;
}
const newAcc = (distinct: boolean): Acc => ({ count: 0, n: 0, sum: 0, min: Infinity, max: -Infinity, set: distinct ? new Set() : undefined });
function addAcc(a: Acc, v: Scalar) {
  if (v !== null && v !== '') a.count++;
  if (a.set && v !== null && v !== '') a.set.add(String(v).toLowerCase());
  const n = toNumberLoose(v);
  if (n !== null) {
    a.n++;
    a.sum += n;
    if (n < a.min) a.min = n;
    if (n > a.max) a.max = n;
  }
}
function accValue(a: Acc, agg: PivotAgg): number | null {
  switch (agg) {
    case 'count': return a.count;
    case 'distinct': return a.set!.size;
    case 'sum': return a.n ? a.sum : null;
    case 'average': return a.n ? a.sum / a.n : null;
    case 'min': return a.n ? a.min : null;
    case 'max': return a.n ? a.max : null;
  }
}

export interface PivotResult {
  rowKeys: string[][];
  colKeys: string[]; // [] when no column field
  /** cells[rowIdx][colIdx][valueIdx]; colIdx === colKeys.length is the row total */
  cells: (number | null)[][][];
  totals: (number | null)[][]; // per column (+ grand total) per value
  rowIndexes: number[][]; // underlying table rows for drill-down
  cellIndexes: number[][][];
}

export function computePivot(table: { column: (n: string) => Scalar[] | undefined }, indexes: number[], cfg: PivotConfig, maxCols = 30): PivotResult {
  const label = (v: Scalar) => (v === null || v === '' ? '(Blank)' : isErr(v) ? v.code : String(v));
  const rowCols = cfg.rows.map((r) => table.column(r) ?? []);
  const colCol = cfg.column ? table.column(cfg.column) ?? [] : null;
  const valCols = cfg.values.map((v) => (v.agg === 'count' && !v.column ? null : table.column(v.column) ?? []));

  // column keys: top-N by frequency
  let colKeys: string[] = [];
  if (colCol) {
    const freq = new Map<string, number>();
    for (const i of indexes) freq.set(label(colCol[i]), (freq.get(label(colCol[i])) ?? 0) + 1);
    colKeys = [...freq.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
    if (colKeys.length > maxCols) colKeys = [...colKeys.slice(0, maxCols - 1).sort(), 'Others'];
    else colKeys.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }
  const colIndex = new Map(colKeys.map((k, i) => [k, i]));
  const nc = colKeys.length + 1;
  const nv = cfg.values.length;
  const groups = new Map<string, { key: string[]; accs: Acc[][]; rows: number[]; cellRows: number[][] }>();
  const totalAccs: Acc[][] = Array.from({ length: nc }, () => cfg.values.map((v) => newAcc(v.agg === 'distinct')));
  for (const i of indexes) {
    const key = rowCols.map((c) => label(c[i]));
    const k = key.join('\u0001');
    let g = groups.get(k);
    if (!g) {
      g = { key, accs: Array.from({ length: nc }, () => cfg.values.map((v) => newAcc(v.agg === 'distinct'))), rows: [], cellRows: Array.from({ length: nc }, () => []) };
      groups.set(k, g);
    }
    g.rows.push(i);
    let ci = colKeys.length;
    if (colCol) {
      const ck = label(colCol[i]);
      ci = colIndex.get(ck) ?? colIndex.get('Others')!;
    }
    const targets = colCol ? [ci, colKeys.length] : [colKeys.length];
    for (const t of targets) {
      g.cellRows[t].push(i);
      for (let v = 0; v < nv; v++) {
        const val = valCols[v] ? valCols[v]![i] : 1;
        addAcc(g.accs[t][v], val);
        addAcc(totalAccs[t][v], val);
      }
    }
  }
  const sorted = [...groups.values()].sort((a, b) => {
    for (let j = 0; j < a.key.length; j++) {
      const c = a.key[j].localeCompare(b.key[j], undefined, { numeric: true });
      if (c) return c;
    }
    return 0;
  });
  return {
    rowKeys: sorted.map((g) => g.key),
    colKeys,
    cells: sorted.map((g) => g.accs.map((accs, ci) => accs.map((a, vi) => accValue(a, cfg.values[vi].agg) ?? (ci < 0 ? null : null)))),
    totals: totalAccs.map((accs) => accs.map((a, vi) => accValue(a, cfg.values[vi].agg))),
    rowIndexes: sorted.map((g) => g.rows),
    cellIndexes: sorted.map((g) => g.cellRows),
  };
}

// ---------------------------------------------------------------- Excel export with formulas
const colLetter = (i: number) => XLSX.utils.encode_col(i);
const ERR_CODES: Record<string, number> = { '#DIV/0!': 0x07, '#VALUE!': 0x0f, '#REF!': 0x17, '#NAME?': 0x1d, '#NUM!': 0x24, '#N/A': 0x2a };

/** Translate a hub formula to an A1 Excel formula for row `row` (1-based sheet row); null when not translatable. */
export function toExcelFormula(node: Node, letterOf: (name: string) => string | null, row: number, lastRow: number): string | null {
  const walk = (n: Node, range: boolean): string | null => {
    switch (n.k) {
      case 'num':
        return String(n.v);
      case 'str':
        return `"${n.v.replace(/"/g, '""')}"`;
      case 'bool':
        return n.v ? 'TRUE' : 'FALSE';
      case 'ref': {
        const L = letterOf(n.name);
        if (!L) return null;
        if (!n.at && range) return `$${L}$2:$${L}$${lastRow}`;
        return `${L}${row}`;
      }
      case 'neg': {
        const e = walk(n.e, range);
        return e === null ? null : `-(${e})`;
      }
      case 'pct': {
        const e = walk(n.e, range);
        return e === null ? null : `(${e})%`;
      }
      case 'bin': {
        const l = walk(n.l, range);
        const r = walk(n.r, range);
        return l === null || r === null ? null : `(${l}${n.op}${r})`;
      }
      case 'call': {
        if (NON_EXCEL.has(n.name)) return null;
        const f = FUNCS[n.name];
        const args = n.args.map((a, i) => walk(a, f.kind === 'agg' ? true : f.kind === 'ifs' ? f.isRange!(i, n.args.length) : range));
        if (args.some((a) => a === null)) return null;
        const fname = ['CONCAT', 'TEXTJOIN', 'IFS', 'SWITCH', 'MAXIFS', 'MINIFS', 'IFNA', 'DAYS'].includes(n.name) ? `_xlfn.${n.name}` : n.name;
        return `${fname}(${args.join(',')})`;
      }
    }
  };
  return walk(node, false);
}

export function exportSheet(filename: string, table: WbTable, columns: WbColumn[], order: number[], withFormulas: boolean, sheetName = 'Workbench') {
  const ws: XLSX.WorkSheet = {};
  const lastRow = order.length + 1;
  const letters = new Map(columns.map((c, i) => [c.name.toLowerCase(), colLetter(i)]));
  const letterOf = (n: string) => letters.get(n.toLowerCase()) ?? null;
  columns.forEach((c, ci) => {
    ws[XLSX.utils.encode_cell({ r: 0, c: ci })] = { t: 's', v: c.name };
    const arr = table.column(c.name) ?? [];
    let node: Node | null = null;
    if (withFormulas && c.kind === 'calc') {
      try {
        node = parseFormula(c.calc!.formula);
      } catch {
        node = null;
      }
    }
    order.forEach((ri, k) => {
      const v = arr[ri];
      const addr = XLSX.utils.encode_cell({ r: k + 1, c: ci });
      const cell: XLSX.CellObject = v === null || v === undefined ? { t: 'z' } : isErr(v) ? { t: 'e', v: ERR_CODES[v.code] ?? 0x0f, w: v.code } : typeof v === 'number' ? { t: 'n', v } : typeof v === 'boolean' ? { t: 'b', v } : { t: 's', v };
      if (typeof v === 'number' && (c.format === 'date' || c.format === 'datetime')) cell.z = c.format === 'date' ? 'yyyy-mm-dd' : 'yyyy-mm-dd hh:mm:ss';
      if (typeof v === 'number' && c.format === 'percent') cell.z = '0.0%';
      if (node) {
        const f = toExcelFormula(node, letterOf, k + 2, lastRow);
        if (f) cell.f = f;
      }
      ws[addr] = cell;
    });
  });
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(order.length, 1), c: Math.max(columns.length - 1, 0) } });
  ws['!cols'] = columns.map((c) => ({ wch: Math.min(40, Math.max(10, c.name.length + 2)) }));
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: order.length, c: Math.max(columns.length - 1, 0) } }) };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${filename}.xlsx`, { compression: true });
}

export { msToSerial };
