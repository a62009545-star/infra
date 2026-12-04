// Turns raw stored rows into analysable incidents, following the calculation rules:
// blanks are never zero, invalid values are tracked, Resolution Duration and Up Time
// are standardized separately, and duplicates are removed by a configurable key.
import { CANONICAL_FIELDS, FIELD_BY_KEY, normalizeHeader, type FieldMap } from './fields';
import { isBlank, monthKey, parseDate, parseDuration, parseNumber, quarterKey } from './parse';
import type { CellValue, ColumnIssue, Incident, RawRecord, Settings, StatusClass, UploadMeta, ValidationReport, ValueState } from './types';

export function resolveRaw(data: Record<string, CellValue>, cols: string[] | undefined): CellValue {
  if (!cols) return null;
  for (const c of cols) {
    const v = data[c];
    if (!isBlank(v)) return v;
  }
  return null;
}

export function toStr(v: CellValue): string {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

function classifyImpact(s: string): 'SA' | 'NSA' | null {
  const u = s.toUpperCase().replace(/[^A-Z]/g, '');
  if (!u) return null;
  if (u.startsWith('NSA') || u.includes('NONSERVICE') || u === 'NONSA') return 'NSA';
  if (u.startsWith('SA') || u.includes('SERVICEAFFECT')) return 'SA';
  return null;
}

function classifyStatus(s: string, settings: Settings): StatusClass {
  const l = s.toLowerCase().trim();
  if (!l) return 'Unknown';
  if (settings.closedStatuses.some((x) => l === x || l.startsWith(x))) return 'Closed';
  if (settings.pendingStatuses.some((x) => l === x || l.startsWith(x))) return 'Pending';
  return 'Open';
}

function yesNo(s: string): boolean | null {
  const l = s.toLowerCase();
  if (!l) return null;
  if (['yes', 'y', 'true', '1', 'sa', 'affected', 'service affecting'].includes(l)) return true;
  if (['no', 'n', 'false', '0', 'nsa', 'not affected', 'non service affecting'].includes(l)) return false;
  return null;
}

export function getDateValue(data: Record<string, CellValue>, field: string, fieldMap: FieldMap): CellValue {
  if (field.startsWith('col:')) return data[field.slice(4)] ?? null;
  return resolveRaw(data, fieldMap[field]);
}

export function buildIncident(rec: RawRecord, meta: UploadMeta | undefined, settings: Settings): Incident {
  const { fieldMap } = settings;
  const v: Record<string, string> = {};
  for (const f of CANONICAL_FIELDS) {
    const cols = fieldMap[f.key];
    if (cols) v[f.key] = toStr(resolveRaw(rec.data, cols));
  }
  const keyParts = settings.uniqueKeys.map((k) => v[k] ?? '');
  const key = keyParts.every((p) => p === '') ? null : keyParts.join('||').toUpperCase();

  const rawDate = getDateValue(rec.data, settings.primaryDateField, fieldMap);
  const date = parseDate(rawDate, settings.dateOrder);
  const dateState: ValueState = isBlank(rawDate) ? 'blank' : date === null ? 'invalid' : 'ok';

  const rawRes = resolveRaw(rec.data, fieldMap.resolutionDuration);
  const resHrs = parseDuration(rawRes, settings.durationUnit);
  const resState: ValueState = isBlank(rawRes) ? 'blank' : resHrs === null ? 'invalid' : 'ok';

  // Up Time: either a duration, or a restoration timestamp (then: Up Time − start field).
  const rawUp = resolveRaw(rec.data, fieldMap.upTime);
  let upHrs: number | null = null;
  if (!isBlank(rawUp)) {
    const asTs = settings.uptimeMode !== 'duration' ? parseDate(rawUp, settings.dateOrder) : null;
    const looksTimestamp = asTs !== null && (settings.uptimeMode === 'timestamp' || /\d{4}|[A-Za-z]{3}/.test(String(rawUp)) || typeof rawUp === 'number');
    if (looksTimestamp && asTs !== null) {
      const start = parseDate(resolveRaw(rec.data, fieldMap[settings.uptimeStartField]), settings.dateOrder);
      if (start !== null && asTs >= start) upHrs = (asTs - start) / 3600000;
    } else if (settings.uptimeMode !== 'timestamp') {
      upHrs = parseDuration(rawUp, settings.durationUnit);
    }
  }
  const upState: ValueState = isBlank(rawUp) ? 'blank' : upHrs === null ? 'invalid' : 'ok';

  const reopenRaw = v.reopenCount ?? '';
  const reopen = reopenRaw === '' ? null : parseNumber(reopenRaw);

  return {
    id: `${rec.uploadId}:${rec.sheet}:${rec.row}`,
    uploadId: rec.uploadId,
    sourceFile: meta?.fileName ?? '(unknown file)',
    uploadedAt: meta?.uploadedAt ?? '',
    sheet: rec.sheet,
    row: rec.row,
    data: rec.data,
    v,
    key,
    date,
    dateState,
    month: date !== null ? monthKey(date) : null,
    quarter: date !== null ? quarterKey(date) : null,
    year: date !== null ? new Date(date).getUTCFullYear() : null,
    resHrs,
    resState,
    upHrs,
    upState,
    holdHrs: parseDuration(resolveRaw(rec.data, fieldMap.holdoverDuration), settings.durationUnit),
    reopen,
    impact: classifyImpact(v.incidentImpact ?? ''),
    serviceAffecting: yesNo(v.serviceAffecting ?? ''),
    statusClass: classifyStatus(v.status ?? '', settings),
    downLinks: parseNumber(v.downLinkCount ?? ''),
  };
}

export interface DatasetStats {
  totalRows: number;
  uniqueIncidents: number;
  duplicateRows: number;
  rowsWithoutKey: number;
  duplicateKeys: number; // keys that appear more than once
}

/** De-duplicate across all files. Strategy "latest" keeps the most recently uploaded row (latest snapshot). */
export function dedupe(all: Incident[], strategy: Settings['dedupStrategy']): { unique: Incident[]; stats: DatasetStats; dupCount: Map<string, number> } {
  const byKey = new Map<string, Incident>();
  const dupCount = new Map<string, number>();
  const unique: Incident[] = [];
  let noKey = 0;
  for (const inc of all) {
    if (inc.key === null) {
      noKey++;
      unique.push(inc);
      continue;
    }
    dupCount.set(inc.key, (dupCount.get(inc.key) ?? 0) + 1);
    const cur = byKey.get(inc.key);
    if (!cur) byKey.set(inc.key, inc);
    else {
      const newer = inc.uploadedAt > cur.uploadedAt || (inc.uploadedAt === cur.uploadedAt && inc.row > cur.row);
      if ((strategy === 'latest' && newer) || (strategy === 'first' && !newer)) byKey.set(inc.key, inc);
    }
  }
  for (const inc of byKey.values()) unique.push(inc);
  let duplicateKeys = 0;
  for (const n of dupCount.values()) if (n > 1) duplicateKeys++;
  return {
    unique,
    dupCount,
    stats: {
      totalRows: all.length,
      uniqueIncidents: unique.length,
      duplicateRows: all.length - unique.length,
      rowsWithoutKey: noKey,
      duplicateKeys,
    },
  };
}

/** Detect columns whose text values mostly parse as dates. */
export function detectDateColumns(headers: string[], rows: { data: Record<string, CellValue> }[], order: Settings['dateOrder']): string[] {
  const sample = rows.slice(0, 400);
  const out: string[] = [];
  for (const h of headers) {
    let nonBlank = 0;
    let ok = 0;
    for (const r of sample) {
      const v = r.data[h];
      if (isBlank(v) || typeof v !== 'string') continue;
      nonBlank++;
      if (/\d/.test(v) && /[-/:A-Za-z]/.test(v) && parseDate(v, order) !== null) ok++;
    }
    if (nonBlank >= 1 && ok / nonBlank >= 0.6) out.push(h);
  }
  return out;
}

function issuesFor(columns: string[], rows: { data: Record<string, CellValue> }[], parser: (v: CellValue) => unknown): ColumnIssue[] {
  const res: ColumnIssue[] = [];
  for (const col of columns) {
    let invalid = 0;
    const samples: string[] = [];
    for (const r of rows) {
      const v = r.data[col];
      if (isBlank(v)) continue;
      if (parser(v) === null) {
        invalid++;
        if (samples.length < 5 && !samples.includes(String(v))) samples.push(String(v));
      }
    }
    if (invalid) res.push({ column: col, invalidCount: invalid, samples });
  }
  return res;
}

export function validateSheetData(opts: {
  headers: string[];
  rows: { data: Record<string, CellValue> }[];
  fieldMap: FieldMap;
  settings: Settings;
  existingKeys: Set<string>;
  sheets: ValidationReport['sheets'];
  blankHeaders: string[];
  duplicateHeaders: string[];
}): { report: ValidationReport; dateColumns: string[]; keys: (string | null)[] } {
  const { headers, rows, fieldMap, settings } = opts;
  const hs = new Set(headers);
  const missing = CANONICAL_FIELDS.filter((f) => f.standard && !(fieldMap[f.key] ?? []).some((c) => hs.has(c))).map((f) => f.label);
  const emptyColumns = headers.filter((h) => rows.every((r) => isBlank(r.data[h])));

  const detected = detectDateColumns(headers, rows, settings.dateOrder);
  // Date columns: mapped date fields, plus any header (incl. duplicate variants like "Last ETR Time (2)")
  // whose name matches a known date field alias.
  const dateAliases = new Set(CANONICAL_FIELDS.filter((f) => f.kind === 'date').flatMap((f) => f.aliases.map(normalizeHeader)));
  const canonicalDateCols = [
    ...CANONICAL_FIELDS.filter((f) => f.kind === 'date').flatMap((f) => fieldMap[f.key] ?? []),
    ...headers.filter((h) => dateAliases.has(normalizeHeader(h)) || /\b(date|time)\b/i.test(h.replace(/\(\d+\)$/, '')) && !/duration|up ?time|hours?/i.test(h)),
  ].filter((c) => hs.has(c) && !emptyColumns.includes(c));
  const dateColumns = Array.from(new Set([...canonicalDateCols, ...detected]));
  const durationCols = CANONICAL_FIELDS.filter((f) => f.kind === 'duration' && f.key !== 'upTime')
    .flatMap((f) => fieldMap[f.key] ?? [])
    .filter((c) => hs.has(c));

  const invalidDates = issuesFor(dateColumns, rows, (v) => parseDate(v, settings.dateOrder));
  const invalidDurations = issuesFor(durationCols, rows, (v) => parseDuration(v, settings.durationUnit));
  const upCols = (fieldMap.upTime ?? []).filter((c) => hs.has(c));
  invalidDurations.push(
    ...issuesFor(upCols, rows, (v) => parseDuration(v, settings.durationUnit) ?? parseDate(v, settings.dateOrder)),
  );

  const keys = rows.map((r) => {
    const parts = settings.uniqueKeys.map((k) => toStr(resolveRaw(r.data, fieldMap[k])));
    return parts.every((p) => p === '') ? null : parts.join('||').toUpperCase();
  });
  const seen = new Set<string>();
  let within = 0;
  let existing = 0;
  let blank = 0;
  for (const k of keys) {
    if (k === null) {
      blank++;
      continue;
    }
    if (seen.has(k)) within++;
    else {
      seen.add(k);
      if (opts.existingKeys.has(k)) existing++;
    }
  }
  return {
    dateColumns,
    keys,
    report: {
      sheets: opts.sheets,
      missingColumns: missing,
      blankHeaders: opts.blankHeaders,
      duplicateHeaders: opts.duplicateHeaders,
      emptyColumns,
      invalidDates,
      invalidDurations,
      blankIncidentNumbers: blank,
      duplicatesWithinFile: within,
      duplicatesExisting: existing,
    },
  };
}

export function fieldLabel(key: string): string {
  if (key.startsWith('col:')) return key.slice(4);
  return FIELD_BY_KEY[key]?.label ?? key;
}
