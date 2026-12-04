import clsx from 'clsx';
import { ArrowDown, ArrowUp, Columns3, Download, Search } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { CANONICAL_FIELDS, FIELD_BY_KEY } from '../lib/fields';
import { exportCsv, exportXlsx, incidentsToTable, stamp } from '../lib/export';
import { formatDateTime, formatHours } from '../lib/parse';
import type { Incident } from '../lib/types';
import { useData } from '../store/DataContext';
import { useDrill } from '../components/Drill';
import { RequireData } from '../components/shared';
import { Button, Card, MultiSelect, PageHeader, useClickOutside } from '../components/ui';

const META_COLS = ['__file', '__date', '__res', '__up', '__class'];
const META_LABEL: Record<string, string> = { __file: 'Source File', __date: 'Analysis Date', __res: 'Resolution (std.)', __up: 'Up Time (std.)', __class: 'Status Class' };

function cell(i: Incident, c: string): string | number | null {
  if (c.startsWith('f:')) return i.v[c.slice(2)] || null;
  switch (c) {
    case '__file': return i.sourceFile;
    case '__date': return i.date;
    case '__res': return i.resHrs;
    case '__up': return i.upHrs;
    case '__class': return i.statusClass;
    default: {
      const v = i.data[c];
      return v === null || v === undefined ? null : typeof v === 'boolean' ? String(v) : v;
    }
  }
}
function display(i: Incident, c: string) {
  if (c === '__date') return formatDateTime(i.date);
  if (c === '__res') return i.resHrs === null ? '' : formatHours(i.resHrs);
  if (c === '__up') return i.upHrs === null ? '' : formatHours(i.upHrs);
  const v = cell(i, c);
  return v === null ? '' : String(v);
}

export default function ExplorerPage() {
  const { filtered, allRows, uploads, settings, filterOptions } = useData();
  const { openIncident } = useDrill();
  const allCols = useMemo(() => Array.from(new Set(uploads.flatMap((u) => u.columns))), [uploads]);
  const defaultCols = useMemo(() => {
    const keys = ['incidentNumber', 'domain', 'circle', 'site', 'nodeName', 'category', 'incidentImpact', 'status', 'resolutionDuration', 'vendor'];
    const cols = keys.filter((k) => settings.fieldMap[k]?.length).map((k) => `f:${k}`);
    return ['__date', ...cols, '__res', '__file'];
  }, [settings.fieldMap, allCols]);
  const [visible, setVisible] = useState<string[] | null>(null);
  const cols = visible ?? defaultCols;
  const [q, setQ] = useState('');
  const [qField, setQField] = useState<'any' | 'incidentNumber' | 'site' | 'nodeName' | 'circle'>('any');
  const [local, setLocal] = useState<{ domain: string[]; category: string[]; status: string[]; from: string; to: string }>({ domain: [], category: [], status: [], from: '', to: '' });
  const [includeDup, setIncludeDup] = useState(false);
  const [sort, setSort] = useState<{ c: string; dir: 'asc' | 'desc' }>({ c: '__date', dir: 'desc' });
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [colsOpen, setColsOpen] = useState(false);
  const colRef = useRef<HTMLDivElement>(null);
  useClickOutside(colRef, () => setColsOpen(false));

  const base = includeDup ? allRows : filtered;
  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const from = local.from ? Date.UTC(+local.from.slice(0, 4), +local.from.slice(5, 7) - 1, +local.from.slice(8, 10)) : null;
    const to = local.to ? Date.UTC(+local.to.slice(0, 4), +local.to.slice(5, 7) - 1, +local.to.slice(8, 10)) + 86399999 : null;
    const sets = { domain: new Set(local.domain), category: new Set(local.category), status: new Set(local.status) };
    let r = base.filter((i) => {
      if (from !== null && (i.date === null || i.date < from)) return false;
      if (to !== null && (i.date === null || i.date > to)) return false;
      for (const k of ['domain', 'category', 'status'] as const) if (sets[k].size && !sets[k].has(i.v[k] || '(Blank)')) return false;
      if (!ql) return true;
      if (qField !== 'any') return (i.v[qField] ?? '').toLowerCase().includes(ql);
      return ['incidentNumber', 'site', 'nodeName', 'circle'].some((k) => (i.v[k] ?? '').toLowerCase().includes(ql)) || Object.values(i.data).some((v) => v !== null && String(v).toLowerCase().includes(ql));
    });
    const dir = sort.dir === 'asc' ? 1 : -1;
    r = [...r].sort((a, b) => {
      const x = cell(a, sort.c);
      const y = cell(b, sort.c);
      if (x === y) return 0;
      if (x === null || x === '') return 1;
      if (y === null || y === '') return -1;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir;
    });
    return r;
  }, [base, q, qField, local, sort]);

  const pages = Math.max(1, Math.ceil(rows.length / size));
  const p = Math.min(page, pages - 1);
  const shown = rows.slice(p * size, p * size + size);

  const exportRows = (fmt: 'xlsx' | 'csv') => {
    const t = incidentsToTable(rows, allCols, 'Filtered incidents');
    if (fmt === 'xlsx') exportXlsx(`incidents-${stamp()}`, [t]);
    else exportCsv(`incidents-${stamp()}`, [t]);
  };

  const fieldCols = CANONICAL_FIELDS.filter((f) => settings.fieldMap[f.key]?.length).map((f) => `f:${f.key}`);
  const colLabel = (c: string) => (c.startsWith('f:') ? `${FIELD_BY_KEY[c.slice(2)]?.label ?? c} ◆` : META_LABEL[c] ?? c);

  return (
    <RequireData>
      <PageHeader
        title="Incident Data Explorer"
        subtitle={`${rows.length.toLocaleString()} matching ${includeDup ? 'rows (including duplicates)' : 'unique incidents'} · ${allCols.length} uploaded columns`}
        actions={
          <>
            <Button onClick={() => exportRows('xlsx')}><Download size={14} /> Excel</Button>
            <Button onClick={() => exportRows('csv')}><Download size={14} /> CSV</Button>
          </>
        }
      />
      <Card className="mb-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-[280px] flex-1 items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5">
            <Search size={15} className="text-slate-400" />
            <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search incident number, site, node, circle…" className="w-full text-sm outline-none" />
            <select value={qField} onChange={(e) => setQField(e.target.value as typeof qField)} className="text-xs text-slate-600 outline-none">
              <option value="any">All fields</option>
              <option value="incidentNumber">Incident Number</option>
              <option value="site">Site</option>
              <option value="nodeName">Node Name</option>
              <option value="circle">Circle</option>
            </select>
          </div>
          <label className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-500">From <input type="date" value={local.from} onChange={(e) => setLocal({ ...local, from: e.target.value })} className="text-sm text-slate-800 outline-none" /></label>
          <label className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-500">To <input type="date" value={local.to} onChange={(e) => setLocal({ ...local, to: e.target.value })} className="text-sm text-slate-800 outline-none" /></label>
          <MultiSelect label="Domain" width="w-40" options={filterOptions.domain ?? []} value={local.domain} onChange={(v) => setLocal({ ...local, domain: v })} />
          <MultiSelect label="Category" width="w-40" options={filterOptions.category ?? []} value={local.category} onChange={(v) => setLocal({ ...local, category: v })} />
          <MultiSelect label="Status" width="w-40" options={filterOptions.status ?? []} value={local.status} onChange={(v) => setLocal({ ...local, status: v })} />
          <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={includeDup} onChange={(e) => setIncludeDup(e.target.checked)} /> Include duplicate rows</label>
          <div className="relative" ref={colRef}>
            <Button onClick={() => setColsOpen((o) => !o)}><Columns3 size={14} /> Columns ({cols.length})</Button>
            {colsOpen && (
              <div className="absolute right-0 z-30 mt-1 w-80 rounded-lg border border-slate-200 bg-white p-2 shadow-xl">
                <div className="mb-1 flex justify-between px-1 text-xs">
                  <button className="text-accent-500 hover:underline" onClick={() => setVisible([...META_COLS, ...fieldCols, ...allCols])}>Show all</button>
                  <button className="text-slate-500 hover:underline" onClick={() => setVisible(null)}>Reset</button>
                </div>
                <div className="scroll-thin max-h-80 overflow-auto">
                  {[...META_COLS, ...fieldCols, ...allCols].map((c) => (
                    <label key={c} className="flex items-center gap-2 rounded px-1 py-1 text-sm hover:bg-slate-50">
                      <input type="checkbox" checked={cols.includes(c)} onChange={(e) => setVisible(e.target.checked ? [...cols, c] : cols.filter((x) => x !== c))} />
                      <span className={clsx('truncate', (c.startsWith('__') || c.startsWith('f:')) && 'italic text-navy-700')}>{colLabel(c)}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">◆ = mapped field (resolved across differently-named columns). Global filters from the header also apply{includeDup ? ' (duplicates view ignores global filters)' : ''}.</p>
      </Card>
      <Card>
        <div className="scroll-thin overflow-auto" style={{ maxHeight: '65vh' }}>
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50">
              <tr>
                {cols.map((c) => (
                  <th key={c} onClick={() => setSort((s) => ({ c, dir: s.c === c && s.dir === 'desc' ? 'asc' : 'desc' }))} className="cursor-pointer whitespace-nowrap border-b border-slate-200 px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wider text-slate-500 hover:text-navy-800">
                    <span className="inline-flex items-center gap-1">{colLabel(c)}{sort.c === c && (sort.dir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((i) => (
                <tr key={i.id} onClick={() => openIncident(i)} className="cursor-pointer border-b border-slate-100 hover:bg-accent-50">
                  {cols.map((c) => (
                    <td key={c} className="max-w-[280px] truncate whitespace-nowrap px-3 py-1.5 text-slate-700" title={display(i, c)}>{display(i, c)}</td>
                  ))}
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={cols.length} className="px-3 py-8 text-center text-xs text-slate-400">No matching incidents</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-2 text-xs text-slate-500">
          <span>{rows.length ? `${(p * size + 1).toLocaleString()}–${Math.min(rows.length, (p + 1) * size).toLocaleString()} of ${rows.length.toLocaleString()}` : '0 rows'}</span>
          <div className="flex items-center gap-2">
            <select value={size} onChange={(e) => { setSize(+e.target.value); setPage(0); }} className="rounded border border-slate-200 px-1 py-0.5">
              {[25, 50, 100, 250].map((n) => <option key={n} value={n}>{n} / page</option>)}
            </select>
            <Button size="sm" disabled={p === 0} onClick={() => setPage(0)}>First</Button>
            <Button size="sm" disabled={p === 0} onClick={() => setPage(p - 1)}>Prev</Button>
            <span>Page {p + 1} / {pages}</span>
            <Button size="sm" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>Next</Button>
            <Button size="sm" disabled={p >= pages - 1} onClick={() => setPage(pages - 1)}>Last</Button>
          </div>
        </div>
      </Card>
    </RequireData>
  );
}
