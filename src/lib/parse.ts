// Value parsing helpers. Dates are represented as "naive" epoch milliseconds
// (wall-clock components stored via Date.UTC) so no timezone shifting happens.

export type DateOrder = 'DMY' | 'MDY';
export type DurationUnit = 'seconds' | 'minutes' | 'hours' | 'days';

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
};

export function isBlank(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
}

/** Excel serial date (1900 system) → naive epoch ms. */
export function excelSerialToMs(serial: number): number {
  return Math.round((serial - 25569) * 86400000);
}

function mk(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): number | null {
  if (y < 100) y += y < 70 ? 2000 : 1900;
  if (mo < 0 || mo > 11 || d < 1 || d > 31 || h > 24 || mi > 59 || s > 60) return null;
  const t = Date.UTC(y, mo, d, h, mi, s);
  const dt = new Date(t);
  if (dt.getUTCDate() !== d) return null; // e.g. 31-Feb
  if (y < 1990 || y > 2100) return null;
  return t;
}

function parseTime(rest: string): [number, number, number] | null {
  const m = rest.trim().match(/^(\d{1,2})(?::(\d{1,2}))?(?::(\d{1,2}))?(?:\.\d+)?\s*(am|pm)?/i);
  if (!m) return rest.trim() === '' ? [0, 0, 0] : null;
  let h = +m[1];
  const mi = m[2] ? +m[2] : 0;
  const s = m[3] ? +m[3] : 0;
  const ap = m[4]?.toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  return [h, mi, s];
}

/** Parse many date/time representations; returns naive ms or null when invalid. */
export function parseDate(v: unknown, order: DateOrder = 'DMY'): number | null {
  if (isBlank(v)) return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : Date.UTC(v.getFullYear(), v.getMonth(), v.getDate(), v.getHours(), v.getMinutes(), v.getSeconds());
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) return excelSerialToMs(v); // Excel serial
    return null;
  }
  const s = String(v).trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) return parseDate(Number(s), order);
  let m: RegExpMatchArray | null;
  // ISO: 2025-03-01 or 2025-03-01T10:20:30 / 2025/03/01 10:20
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(.*))?$/))) {
    const t = parseTime((m[4] ?? '').replace(/(Z|[+-]\d{2}:?\d{2})$/, ''));
    if (!t) return null;
    return mk(+m[1], +m[2] - 1, +m[3], ...t);
  }
  // 01-03-2025 / 01/03/25 [time]
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[\s,T]+(.*))?$/))) {
    const t = parseTime(m[4] ?? '');
    if (!t) return null;
    let a = +m[1], b = +m[2];
    let d: number, mo: number;
    if (order === 'DMY') { d = a; mo = b; } else { mo = a; d = b; }
    if (mo > 12 && d <= 12) { const x = d; d = mo; mo = x; } // obvious swap
    return mk(+m[3], mo - 1, d, ...t);
  }
  // 01-Mar-2025 / 1 Mar 2025 [time]
  if ((m = s.match(/^(\d{1,2})[-\s/]([A-Za-z]{3,9})[-\s/,]+(\d{2,4})(?:[\s,T:]+(.*))?$/))) {
    const mo = MONTHS[m[2].toLowerCase().slice(0, m[2].length === 4 ? 4 : 3)] ?? MONTHS[m[2].toLowerCase().slice(0, 3)];
    if (mo === undefined) return null;
    const t = parseTime(m[4] ?? '');
    if (!t) return null;
    return mk(+m[3], mo, +m[1], ...t);
  }
  // Mar 1, 2025 [time]
  if ((m = s.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})(?:[\s,T]+(.*))?$/))) {
    const mo = MONTHS[m[1].toLowerCase().slice(0, 3)];
    if (mo === undefined) return null;
    const t = parseTime(m[4] ?? '');
    if (!t) return null;
    return mk(+m[3], mo, +m[2], ...t);
  }
  return null;
}

const UNIT_HOURS: Record<DurationUnit, number> = { seconds: 1 / 3600, minutes: 1 / 60, hours: 1, days: 24 };

/**
 * Parse a duration to standardized HOURS. Accepts "HH:MM:SS", "HH:MM", "D:HH:MM:SS",
 * "2 days 03:04:05", "5d 3h 2m", "12 hrs", "45 min", or plain numbers (interpreted using `numericUnit`).
 * Returns null for blank/invalid/negative values.
 */
export function parseDuration(v: unknown, numericUnit: DurationUnit = 'minutes'): number | null {
  if (isBlank(v)) return null;
  if (typeof v === 'number') return isFinite(v) && v >= 0 ? v * UNIT_HOURS[numericUnit] : null;
  let s = String(v).trim().toLowerCase();
  if (/^-/.test(s)) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s) * UNIT_HOURS[numericUnit];
  let days = 0;
  const dm = s.match(/^(\d+(?:\.\d+)?)\s*(?:days?|d)\b[\s,]*(.*)$/);
  if (dm && /[:\d]/.test(dm[2] ?? '') && (dm[2] ?? '').includes(':')) {
    days = parseFloat(dm[1]);
    s = dm[2];
  }
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d+):(\d{1,2}):(\d{1,2}):(\d{1,2})(?:\.\d+)?$/))) {
    return +m[1] * 24 + +m[2] + +m[3] / 60 + +m[4] / 3600;
  }
  if ((m = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?(?:\.\d+)?$/))) {
    return days * 24 + +m[1] + +m[2] / 60 + (m[3] ? +m[3] / 3600 : 0);
  }
  // token based: 5d 3h 2m 10s / 12 hrs / 45 mins
  const re = /(\d+(?:\.\d+)?)\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/g;
  let total = 0;
  let matched = false;
  let consumed = '';
  while ((m = re.exec(s) as RegExpMatchArray | null)) {
    matched = true;
    consumed += m[0];
    const n = parseFloat(m[1]);
    const u = m[2];
    if (u.startsWith('d')) total += n * 24;
    else if (u.startsWith('h')) total += n;
    else if (u.startsWith('m')) total += n / 60;
    else total += n / 3600;
  }
  if (matched && s.replace(/[\s,]/g, '').length <= consumed.replace(/\s/g, '').length + 2) return days * 24 + total;
  return null;
}

export function parseNumber(v: unknown): number | null {
  if (isBlank(v)) return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const s = String(v).trim().replace(/,/g, '');
  return /^-?\d+(\.\d+)?$/.test(s) ? parseFloat(s) : null;
}

export function parseBool(v: unknown): boolean | null {
  if (isBlank(v)) return null;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = String(v).trim().toLowerCase();
  if (['yes', 'y', 'true', '1', 'sa', 'affected', 'down'].includes(s)) return true;
  if (['no', 'n', 'false', '0', 'nsa', 'not affected', 'na', 'n/a', 'up'].includes(s)) return false;
  return null;
}

export const pad = (n: number) => String(n).padStart(2, '0');

export function formatDateTime(ms: number | null | undefined, withTime = true): string {
  if (ms === null || ms === undefined) return '';
  const d = new Date(ms);
  const base = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return withTime ? `${base} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}` : base;
}

export function formatHours(h: number | null | undefined): string {
  if (h === null || h === undefined || !isFinite(h)) return '—';
  const totalMin = Math.round(h * 60);
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  return `${hh.toLocaleString()}h ${pad(mm)}m`;
}

export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function monthKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}
export function monthLabel(key: string): string {
  const [y, m] = key.split('-');
  return `${MONTH_NAMES[+m - 1]} ${y}`;
}
export function quarterKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
}
