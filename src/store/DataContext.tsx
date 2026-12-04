import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CANONICAL_FIELDS, type FieldMap } from '../lib/fields';
import { buildIncident, dedupe, type DatasetStats } from '../lib/process';
import { store, type Progress } from '../lib/store';
import { DEFAULT_SETTINGS, type Incident, type RawRecord, type Settings, type UploadMeta } from '../lib/types';

export const FILTER_DIMS: { key: string; label: string }[] = [
  { key: 'domain', label: 'Domain' },
  { key: 'internalExternal', label: 'Internal/External' },
  { key: 'incidentImpact', label: 'Incident Impact' },
  { key: 'circle', label: 'Circle' },
  { key: 'region', label: 'Region' },
  { key: 'site', label: 'Site' },
  { key: 'category', label: 'Category' },
  { key: 'equipmentType', label: 'Equipment Type' },
  { key: 'vendor', label: 'Vendor' },
  { key: 'status', label: 'Status' },
  { key: 'assignedGroup', label: 'Assigned Group' },
  { key: 'autoManual', label: 'Auto/Manual' },
  { key: 'serviceAffecting', label: 'Service Affecting' },
  { key: 'technology', label: 'Technology' },
];

export interface Filters {
  dateFrom: string; // YYYY-MM-DD
  dateTo: string;
  years: string[];
  months: string[]; // '01'..'12'
  quarters: string[]; // 'Q1'..'Q4'
  dims: Record<string, string[]>;
}

export const EMPTY_FILTERS: Filters = { dateFrom: '', dateTo: '', years: [], months: [], quarters: [], dims: {} };

export function activeFilterCount(f: Filters) {
  return (
    (f.dateFrom ? 1 : 0) + (f.dateTo ? 1 : 0) + f.years.length + f.months.length + f.quarters.length +
    Object.values(f.dims).reduce((a, b) => a + b.length, 0)
  );
}

interface Ctx {
  loading: boolean;
  progress: { done: number; total: number; label?: string } | null;
  error: string | null;
  mode: 'supabase' | 'local';
  uploads: UploadMeta[];
  metaById: Map<string, UploadMeta>;
  settings: Settings;
  allRows: Incident[]; // every stored row (incl. duplicates)
  incidents: Incident[]; // de-duplicated master dataset
  dupCount: Map<string, number>;
  stats: DatasetStats;
  filtered: Incident[];
  filters: Filters;
  filterOptions: Record<string, string[]>;
  dateFieldOptions: { value: string; label: string }[];
  setFilters: (f: Filters | ((p: Filters) => Filters)) => void;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  addUpload: (meta: UploadMeta, records: RawRecord[], file: File | null, mapping: FieldMap, onProgress?: Progress) => Promise<void>;
  deleteUpload: (meta: UploadMeta) => Promise<void>;
  reload: () => Promise<void>;
  existingKeys: Set<string>;
}

const DataCtx = createContext<Ctx | null>(null);

export function useData() {
  const c = useContext(DataCtx);
  if (!c) throw new Error('useData outside provider');
  return c;
}

function mergeFieldMap(a: FieldMap, b: FieldMap): FieldMap {
  const out: FieldMap = { ...a };
  for (const [k, cols] of Object.entries(b)) {
    const cur = out[k] ?? [];
    out[k] = [...cur, ...cols.filter((c) => !cur.includes(c))];
  }
  return out;
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<Ctx['progress']>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploads, setUploads] = useState<UploadMeta[]>([]);
  const [raw, setRaw] = useState<RawRecord[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [u, s] = await Promise.all([store.listUploads(), store.getSettings()]);
      setUploads(u);
      if (s) setSettings({ ...DEFAULT_SETTINGS, ...s });
      const recs = await store.loadRecords((done, total, label) => setProgress({ done, total, label }));
      setRaw(recs);
    } catch (e) {
      setError(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));
    } finally {
      setProgress(null);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const metaById = useMemo(() => new Map(uploads.map((u) => [u.id, u])), [uploads]);

  const allRows = useMemo(() => raw.map((r) => buildIncident(r, metaById.get(r.uploadId), settings)), [raw, metaById, settings]);
  const { unique: incidents, stats, dupCount } = useMemo(() => dedupe(allRows, settings.dedupStrategy), [allRows, settings.dedupStrategy]);
  const existingKeys = useMemo(() => new Set(allRows.map((r) => r.key).filter((k): k is string => k !== null)), [allRows]);

  const filterOptions = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const d of FILTER_DIMS) {
      const s = new Set<string>();
      for (const i of incidents) s.add(i.v[d.key] || '(Blank)');
      out[d.key] = [...s].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }
    out.years = [...new Set(incidents.map((i) => i.year).filter((y) => y !== null).map(String))].sort();
    return out;
  }, [incidents]);

  const dateFieldOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    const mappedCols = new Set<string>();
    for (const f of CANONICAL_FIELDS.filter((f) => f.kind === 'date')) {
      const cols = settings.fieldMap[f.key];
      if (cols?.length) {
        opts.push({ value: f.key, label: f.label });
        cols.forEach((c) => mappedCols.add(c));
      }
    }
    const extra = new Set<string>();
    uploads.forEach((u) => u.dateColumns.forEach((c) => !mappedCols.has(c) && extra.add(c)));
    [...extra].sort().forEach((c) => opts.push({ value: `col:${c}`, label: `${c} (column)` }));
    if (!opts.some((o) => o.value === settings.primaryDateField)) opts.unshift({ value: settings.primaryDateField, label: settings.primaryDateField.replace(/^col:/, '') + ' (not mapped)' });
    return opts;
  }, [settings.fieldMap, settings.primaryDateField, uploads]);

  const filtered = useMemo(() => {
    const f = filters;
    if (activeFilterCount(f) === 0) return incidents;
    const from = f.dateFrom ? Date.UTC(+f.dateFrom.slice(0, 4), +f.dateFrom.slice(5, 7) - 1, +f.dateFrom.slice(8, 10)) : null;
    const to = f.dateTo ? Date.UTC(+f.dateTo.slice(0, 4), +f.dateTo.slice(5, 7) - 1, +f.dateTo.slice(8, 10)) + 86399999 : null;
    const years = new Set(f.years);
    const months = new Set(f.months);
    const quarters = new Set(f.quarters);
    const dims = Object.entries(f.dims).filter(([, v]) => v.length).map(([k, v]) => [k, new Set(v)] as const);
    const needsDate = from !== null || to !== null || years.size || months.size || quarters.size;
    return incidents.filter((i) => {
      if (needsDate) {
        if (i.date === null) return false;
        if (from !== null && i.date < from) return false;
        if (to !== null && i.date > to) return false;
        if (years.size && !years.has(String(i.year))) return false;
        if (months.size && !months.has(i.month!.slice(5))) return false;
        if (quarters.size && !quarters.has(i.quarter!.slice(5))) return false;
      }
      for (const [k, set] of dims) if (!set.has(i.v[k] || '(Blank)')) return false;
      return true;
    });
  }, [incidents, filters]);

  const updateSettings = useCallback(
    async (patch: Partial<Settings>) => {
      const next = { ...settingsRef.current, ...patch };
      settingsRef.current = next;
      setSettings(next);
      await store.saveSettings(next);
    },
    [],
  );

  const addUpload = useCallback<Ctx['addUpload']>(
    async (meta, records, file, mapping, onProgress) => {
      await store.addUpload(meta, records, file, onProgress);
      const cur = settingsRef.current;
      const nextSettings = { ...cur, fieldMap: mergeFieldMap(cur.fieldMap, mapping) };
      settingsRef.current = nextSettings;
      await store.saveSettings(nextSettings);
      setSettings(nextSettings);
      setUploads((u) => [...u, meta]);
      setRaw((r) => r.concat(records));
    },
    [],
  );

  const deleteUpload = useCallback(async (meta: UploadMeta) => {
    await store.deleteUpload(meta);
    setUploads((u) => u.filter((x) => x.id !== meta.id));
    setRaw((r) => r.filter((x) => x.uploadId !== meta.id));
  }, []);

  const value: Ctx = {
    loading, progress, error, mode: store.mode, uploads, metaById, settings, allRows, incidents, dupCount, stats,
    filtered, filters, filterOptions, dateFieldOptions, setFilters, updateSettings, addUpload, deleteUpload, reload, existingKeys,
  };
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}
