import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import { CANONICAL_FIELDS } from '../lib/fields';
import { exportXlsx, incidentsToTable, stamp } from '../lib/export';
import { formatDateTime, formatHours } from '../lib/parse';
import type { Incident } from '../lib/types';
import { useData } from '../store/DataContext';
import { Badge, Button, DataTable, Modal, type Column } from './ui';

interface DrillCtx {
  openList: (title: string, incidents: Incident[]) => void;
  openIncident: (inc: Incident) => void;
}
const Ctx = createContext<DrillCtx | null>(null);
export const useDrill = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useDrill outside provider');
  return c;
};

export function statusTone(s: Incident['statusClass']) {
  return s === 'Closed' ? 'green' : s === 'Pending' ? 'amber' : s === 'Open' ? 'blue' : 'slate';
}

export const incidentColumns: Column<Incident>[] = [
  { key: 'no', header: 'Incident Number', value: (i) => i.v.incidentNumber || '', render: (i) => <span className="font-medium text-navy-800">{i.v.incidentNumber || '—'}</span> },
  { key: 'date', header: 'Date', value: (i) => i.date, render: (i) => formatDateTime(i.date) || <span className="text-slate-400">—</span> },
  { key: 'circle', header: 'Circle', value: (i) => i.v.circle ?? '' },
  { key: 'domain', header: 'Domain', value: (i) => i.v.domain ?? '' },
  { key: 'site', header: 'Site', value: (i) => i.v.site ?? '' },
  { key: 'node', header: 'Node', value: (i) => i.v.nodeName ?? '' },
  { key: 'impact', header: 'Impact', value: (i) => i.impact ?? '' },
  { key: 'status', header: 'Status', value: (i) => i.v.status ?? '', render: (i) => <Badge tone={statusTone(i.statusClass)}>{i.v.status || i.statusClass}</Badge> },
  { key: 'res', header: 'Resolution', align: 'right', value: (i) => i.resHrs, render: (i) => formatHours(i.resHrs) },
  { key: 'reopen', header: 'Reopen', align: 'right', value: (i) => i.reopen, render: (i) => (i.reopen === null ? '—' : i.reopen) },
];

export function DrillProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<{ title: string; incidents: Incident[] } | null>(null);
  const [inc, setInc] = useState<Incident | null>(null);
  const openList = useCallback((title: string, incidents: Incident[]) => setList({ title, incidents }), []);
  const openIncident = useCallback((i: Incident) => setInc(i), []);
  const value = useMemo(() => ({ openList, openIncident }), [openList, openIncident]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {list && <IncidentListModal title={list.title} incidents={list.incidents} onClose={() => setList(null)} onOpen={setInc} />}
      {inc && <IncidentDetail inc={inc} onClose={() => setInc(null)} />}
    </Ctx.Provider>
  );
}

function IncidentListModal({ title, incidents, onClose, onOpen }: { title: string; incidents: Incident[]; onClose: () => void; onOpen: (i: Incident) => void }) {
  const { uploads } = useData();
  const cols = useMemo(() => Array.from(new Set(uploads.flatMap((u) => u.columns))), [uploads]);
  return (
    <Modal open onClose={onClose} wide title={<span>{title} <span className="ml-2 text-sm font-normal text-slate-500">{incidents.length.toLocaleString()} incidents</span></span>}>
      <div className="mb-3 flex justify-end">
        <Button size="sm" onClick={() => exportXlsx(`drilldown-${stamp()}`, [incidentsToTable(incidents, cols)])}>
          <Download size={13} /> Export to Excel
        </Button>
      </div>
      <DataTable rows={incidents} columns={incidentColumns} pageSize={15} dense onRowClick={onOpen} initialSort={{ key: 'date', dir: 'desc' }} />
    </Modal>
  );
}

export function IncidentDetail({ inc, onClose }: { inc: Incident; onClose: () => void }) {
  const { dupCount } = useData();
  const [q, setQ] = useState('');
  const entries = Object.entries(inc.data).filter(([k, v]) => (!q || k.toLowerCase().includes(q.toLowerCase()) || String(v ?? '').toLowerCase().includes(q.toLowerCase())));
  const occurrences = inc.key ? dupCount.get(inc.key) ?? 1 : 1;
  const canonicalCols = new Set(CANONICAL_FIELDS.flatMap((f) => f.aliases));
  return (
    <Modal open onClose={onClose} wide title={<span>Incident {inc.v.incidentNumber || '(no number)'}</span>}>
      <div className="mb-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
        <Info label="Status" value={<Badge tone={statusTone(inc.statusClass)}>{inc.v.status || inc.statusClass}</Badge>} />
        <Info label="Impact" value={inc.impact ?? '—'} />
        <Info label="Analysis date" value={formatDateTime(inc.date) || `— (${inc.dateState})`} />
        <Info label="Resolution (std.)" value={inc.resHrs !== null ? formatHours(inc.resHrs) : `— (${inc.resState})`} />
        <Info label="Up Time (std.)" value={inc.upHrs !== null ? formatHours(inc.upHrs) : `— (${inc.upState})`} />
        <Info label="Reopen count" value={inc.reopen ?? '—'} />
        <Info label="Source" value={`${inc.sourceFile} · ${inc.sheet} · row ${inc.row}`} />
        <Info label="Occurrences across uploads" value={occurrences > 1 ? `${occurrences} rows (latest shown)` : '1'} />
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search fields…" className="mb-2 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-accent-400" />
      <div className="scroll-thin max-h-[55vh] overflow-auto rounded-lg border border-slate-100">
        <table className="w-full text-sm">
          <tbody>
            {entries.map(([k, v]) => (
              <tr key={k} className="border-b border-slate-100 last:border-0">
                <td className="w-1/3 bg-slate-50 px-3 py-1.5 align-top text-xs font-medium text-slate-600">
                  {k}
                  {canonicalCols.has(k) ? null : null}
                </td>
                <td className="whitespace-pre-wrap break-words px-3 py-1.5 text-slate-800">{v === null || v === undefined || v === '' ? <span className="text-slate-300">(blank)</span> : String(v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

function Info({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-0.5 text-sm font-medium text-slate-800">{value}</div>
    </div>
  );
}
