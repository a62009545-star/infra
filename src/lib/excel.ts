// Excel reading with SheetJS. Preserves every column, distinguishes duplicate
// headers ("Date", "Date (2)"), names blank headers and keeps empty columns.
import * as XLSX from 'xlsx';
import { normalizeHeader, CANONICAL_FIELDS } from './fields';
import { formatDateTime, excelSerialToMs } from './parse';
import type { CellValue } from './types';

export interface ParsedSheet {
  name: string;
  headerRow: number; // 1-based
  headers: string[];
  blankHeaders: string[];
  duplicateHeaders: string[];
  rows: { row: number; data: Record<string, CellValue> }[];
}

const KNOWN = new Set(CANONICAL_FIELDS.flatMap((f) => f.aliases.map(normalizeHeader)));

function cellValue(cell: XLSX.CellObject | undefined): CellValue {
  if (!cell) return null;
  switch (cell.t) {
    case 'z':
      return null;
    case 'b':
      return cell.v as boolean;
    case 'e':
      return cell.w ?? '#ERROR';
    case 'd': {
      const d = cell.v as Date;
      return formatDateTime(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()));
    }
    case 'n': {
      const fmt = typeof cell.z === 'string' ? cell.z : '';
      if (fmt && XLSX.SSF.is_date(fmt)) {
        // Elapsed-time formats ([h]:mm:ss) are durations: keep their displayed text.
        if (/\[(h|m|s)+\]/i.test(fmt) || (cell.v as number) < 1) return cell.w ?? String(cell.v);
        const ms = excelSerialToMs(cell.v as number);
        const hasTime = /h|s/i.test(fmt.replace(/"[^"]*"/g, ''));
        return formatDateTime(ms, hasTime || (cell.v as number) % 1 !== 0);
      }
      return cell.v as number;
    }
    default: {
      const s = cell.v === undefined || cell.v === null ? '' : String(cell.v);
      return s.trim() === '' ? null : s;
    }
  }
}

function detectHeaderRow(ws: XLSX.WorkSheet, range: XLSX.Range): number {
  let best = range.s.r;
  let bestScore = -1;
  const last = Math.min(range.e.r, range.s.r + 20);
  for (let r = range.s.r; r <= last; r++) {
    let known = 0;
    let filled = 0;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!cell || cell.v === undefined || cell.v === null || String(cell.v).trim() === '') continue;
      filled++;
      if (KNOWN.has(normalizeHeader(String(cell.v)))) known++;
    }
    const score = known * 100 + filled;
    if (score > bestScore && filled > 0) {
      bestScore = score;
      best = r;
    }
    if (known >= 5) break;
  }
  return best;
}

export function parseWorkbook(buf: ArrayBuffer): ParsedSheet[] {
  const wb = XLSX.read(buf, { type: 'array', cellDates: false, cellNF: true, cellText: true, dense: false });
  const out: ParsedSheet[] = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws || !ws['!ref']) continue;
    const range = XLSX.utils.decode_range(ws['!ref']);
    const hr = detectHeaderRow(ws, range);
    const headers: string[] = [];
    const blankHeaders: string[] = [];
    const duplicateHeaders: string[] = [];
    const seen = new Map<string, number>();
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r: hr, c })];
      let h = cell && cell.v !== undefined && cell.v !== null ? String(cell.w ?? cell.v).replace(/\s+/g, ' ').trim() : '';
      if (!h) {
        h = `Column ${XLSX.utils.encode_col(c)}`;
        blankHeaders.push(h);
      }
      const k = h.toLowerCase();
      const n = (seen.get(k) ?? 0) + 1;
      seen.set(k, n);
      if (n > 1) {
        h = `${h} (${n})`;
        duplicateHeaders.push(h);
      }
      headers.push(h);
    }
    const rows: ParsedSheet['rows'] = [];
    for (let r = hr + 1; r <= range.e.r; r++) {
      const data: Record<string, CellValue> = {};
      let any = false;
      for (let c = range.s.c; c <= range.e.c; c++) {
        const v = cellValue(ws[XLSX.utils.encode_cell({ r, c })]);
        data[headers[c - range.s.c]] = v;
        if (v !== null) any = true;
      }
      if (any) rows.push({ row: r + 1, data });
    }
    if (rows.length === 0 && headers.length <= 1) continue;
    out.push({ name, headerRow: hr + 1, headers, blankHeaders, duplicateHeaders, rows });
  }
  return out;
}
