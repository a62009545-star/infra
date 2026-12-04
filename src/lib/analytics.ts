import { monthLabel } from './parse';
import type { Incident } from './types';

export const BLANK = '(Blank)';
export const dim = (inc: Incident, key: string) => inc.v[key] || BLANK;

export interface GroupRow {
  name: string;
  count: number;
  share: number; // % of group total
  open: number;
  closed: number;
  pending: number;
  sa: number;
  nsa: number;
  saPct: number | null; // SA / (SA+NSA)
  serviceAffecting: number;
  reopened: number;
  reopenPct: number; // reopened / count
  reopenSum: number;
  reopenKnown: number;
  avgReopen: number | null;
  avgRes: number | null;
  resValid: number;
  resMissing: number; // blank + invalid
  maxRes: number | null;
  avgUp: number | null;
  upValid: number;
  autoCount: number;
  manualCount: number;
  delayed: number;
}

export function emptyRow(name: string): GroupRow {
  return {
    name, count: 0, share: 0, open: 0, closed: 0, pending: 0, sa: 0, nsa: 0, saPct: null, serviceAffecting: 0,
    reopened: 0, reopenPct: 0, reopenSum: 0, reopenKnown: 0, avgReopen: null, avgRes: null, resValid: 0, resMissing: 0,
    maxRes: null, avgUp: null, upValid: 0, autoCount: 0, manualCount: 0, delayed: 0,
  };
}

const isAuto = (s: string) => /^auto/i.test(s.trim());
const isManual = (s: string) => /^man/i.test(s.trim());

export function aggregate(incs: Incident[], name = 'All', thresholdHrs = Infinity): GroupRow {
  const r = emptyRow(name);
  let resSum = 0;
  let upSum = 0;
  for (const i of incs) {
    r.count++;
    if (i.statusClass === 'Open') r.open++;
    else if (i.statusClass === 'Closed') r.closed++;
    else if (i.statusClass === 'Pending') r.pending++;
    if (i.impact === 'SA') r.sa++;
    else if (i.impact === 'NSA') r.nsa++;
    if (i.serviceAffecting === true) r.serviceAffecting++;
    if (i.reopen !== null) {
      r.reopenKnown++;
      r.reopenSum += i.reopen;
      if (i.reopen > 0) r.reopened++;
    }
    if (i.resHrs !== null) {
      r.resValid++;
      resSum += i.resHrs;
      if (r.maxRes === null || i.resHrs > r.maxRes) r.maxRes = i.resHrs;
      if (i.resHrs > thresholdHrs) r.delayed++;
    } else r.resMissing++;
    if (i.upHrs !== null) {
      r.upValid++;
      upSum += i.upHrs;
    }
    const am = i.v.autoManual ?? '';
    if (isAuto(am)) r.autoCount++;
    else if (isManual(am)) r.manualCount++;
  }
  r.avgRes = r.resValid ? resSum / r.resValid : null;
  r.avgUp = r.upValid ? upSum / r.upValid : null;
  r.saPct = r.sa + r.nsa ? (r.sa / (r.sa + r.nsa)) * 100 : null;
  r.reopenPct = r.count ? (r.reopened / r.count) * 100 : 0;
  r.avgReopen = r.reopenKnown ? r.reopenSum / r.reopenKnown : null;
  return r;
}

export function groupBy<T>(items: T[], keyFn: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = keyFn(it);
    const arr = m.get(k);
    if (arr) arr.push(it);
    else m.set(k, [it]);
  }
  return m;
}

export function groupStats(incs: Incident[], keyFn: (i: Incident) => string, thresholdHrs = Infinity): GroupRow[] {
  const total = incs.length;
  const rows: GroupRow[] = [];
  for (const [k, arr] of groupBy(incs, keyFn)) {
    const r = aggregate(arr, k, thresholdHrs);
    r.share = total ? (r.count / total) * 100 : 0;
    rows.push(r);
  }
  return rows.sort((a, b) => b.count - a.count);
}

export const byField = (key: string) => (i: Incident) => dim(i, key);

/** Month-on-month (or any period) growth; null when previous baseline is zero/absent. */
export function growth(cur: number, prev: number | undefined | null): number | null {
  if (prev === undefined || prev === null || prev === 0) return null;
  return ((cur - prev) / prev) * 100;
}

function nextMonth(k: string): string {
  let [y, m] = k.split('-').map(Number);
  m++;
  if (m > 12) {
    m = 1;
    y++;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}
function nextQuarter(k: string): string {
  let [y, q] = k.split('-Q').map(Number);
  q++;
  if (q > 4) {
    q = 1;
    y++;
  }
  return `${y}-Q${q}`;
}

export type Period = 'month' | 'quarter' | 'year';

export function periodKey(i: Incident, p: Period): string | null {
  if (p === 'month') return i.month;
  if (p === 'quarter') return i.quarter;
  return i.year !== null ? String(i.year) : null;
}

export function periodLabel(k: string, p: Period) {
  return p === 'month' ? monthLabel(k) : k;
}

/** Continuous period series (gaps filled with zero-count periods) with growth vs previous period. */
export function periodSeries(incs: Incident[], p: Period, thresholdHrs = Infinity) {
  const groups = groupBy(
    incs.filter((i) => periodKey(i, p) !== null),
    (i) => periodKey(i, p)!,
  );
  const keys = [...groups.keys()].sort();
  if (!keys.length) return [];
  const all: string[] = [];
  const step = p === 'month' ? nextMonth : p === 'quarter' ? nextQuarter : (k: string) => String(+k + 1);
  for (let k = keys[0]; k <= keys[keys.length - 1] && all.length < 1200; k = step(k)) all.push(k);
  let prev: number | null = null;
  return all.map((k) => {
    const r = aggregate(groups.get(k) ?? [], k, thresholdHrs);
    const g = growth(r.count, prev);
    prev = r.count;
    return { ...r, key: k, label: periodLabel(k, p), growth: g };
  });
}

/** Cross tabulation for stacked charts: rows = periods, columns = top N categories (+ Others). */
export function crossTab(incs: Incident[], p: Period, catFn: (i: Incident) => string, topN = 8) {
  const cats = groupStats(incs, catFn).map((r) => r.name);
  const top = cats.slice(0, topN);
  const topSet = new Set(top);
  const hasOther = cats.length > topN;
  const series = periodSeries(incs, p);
  const byPeriod = groupBy(
    incs.filter((i) => periodKey(i, p) !== null),
    (i) => periodKey(i, p)!,
  );
  const data = series.map((s) => {
    const row: Record<string, string | number> = { key: s.key, label: s.label };
    for (const c of top) row[c] = 0;
    if (hasOther) row['Others'] = 0;
    for (const i of byPeriod.get(s.key) ?? []) {
      const c = catFn(i);
      const col = topSet.has(c) ? c : 'Others';
      row[col] = (row[col] as number) + 1;
    }
    return row;
  });
  return { data, columns: hasOther ? [...top, 'Others'] : top };
}

export const RES_BUCKETS: { label: string; max: number }[] = [
  { label: '≤ 1h', max: 1 },
  { label: '1–4h', max: 4 },
  { label: '4–8h', max: 8 },
  { label: '8–24h', max: 24 },
  { label: '1–2d', max: 48 },
  { label: '2–3d', max: 72 },
  { label: '3–7d', max: 168 },
  { label: '> 7d', max: Infinity },
];

export function durationDistribution(values: number[]) {
  const counts = RES_BUCKETS.map((b) => ({ name: b.label, count: 0 }));
  for (const v of values) {
    const idx = RES_BUCKETS.findIndex((b) => v <= b.max);
    counts[idx].count++;
  }
  return counts;
}

export function quantile(sorted: number[], q: number): number | null {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function describe(values: number[]) {
  const s = [...values].sort((a, b) => a - b);
  const q1 = quantile(s, 0.25);
  const q3 = quantile(s, 0.75);
  const iqr = q1 !== null && q3 !== null ? q3 - q1 : null;
  return {
    n: s.length,
    min: s[0] ?? null,
    max: s[s.length - 1] ?? null,
    mean: s.length ? s.reduce((a, b) => a + b, 0) / s.length : null,
    median: quantile(s, 0.5),
    p90: quantile(s, 0.9),
    q1,
    q3,
    upperFence: iqr !== null && q3 !== null ? q3 + 1.5 * iqr : null,
  };
}

/** Recurrence: groups with ≥ minCount incidents on the same value of a field. */
export function recurring(incs: Incident[], key: string, minCount = 2) {
  return groupStats(
    incs.filter((i) => i.v[key]),
    byField(key),
  ).filter((r) => r.count >= minCount);
}

export const pct = (n: number | null | undefined, digits = 1) => (n === null || n === undefined || !isFinite(n) ? '—' : `${n.toFixed(digits)}%`);
export const num = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toLocaleString());
export const fixed = (n: number | null | undefined, d = 2) => (n === null || n === undefined || !isFinite(n) ? '—' : n.toFixed(d));
