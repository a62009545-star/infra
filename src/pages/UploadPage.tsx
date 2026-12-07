import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Info, Trash2, UploadCloud, X } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { autoDetectMapping, CANONICAL_FIELDS, type FieldMap } from '../lib/fields';
import type { ParsedSheet } from '../lib/excel';
import { validateSheetData } from '../lib/process';
import type { CellValue, RawRecord, UploadMeta, ValidationReport } from '../lib/types';
import { useData } from '../store/DataContext';
import { store } from '../lib/store';
import { Badge, Button, Card, DataTable, Modal, PageHeader, Section, Spinner } from '../components/ui';

interface Staged {
  id: string;
  file: File;
  status: 'parsing' | 'ready' | 'error' | 'importing' | 'done';
  error?: string;
  sheets: ParsedSheet[];
  headers: string[];
  mapping: FieldMap;
  skipExisting: boolean;
  progress?: string;
}

let worker: Worker | null = null;
const pending = new Map<string, { resolve: (s: ParsedSheet[]) => void; reject: (e: Error) => void }>();
function parseInWorker(id: string, buf: ArrayBuffer): Promise<ParsedSheet[]> {
  if (!worker) {
    worker = new Worker(new URL('../lib/excel.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: string; sheets?: ParsedSheet[]; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.error) p.reject(new Error(e.data.error));
      else p.resolve(e.data.sheets!);
    };
  }
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ id, buf }, [buf]);
  });
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const fmtSize = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

export default function UploadPage() {
  const { uploads, addUpload, deleteUpload, settings, existingKeys, incidents, allRows, mode } = useData();
  const [staged, setStaged] = useState<Staged[]>([]);
  const [drag, setDrag] = useState(false);
  const [detail, setDetail] = useState<UploadMeta | null>(null);
  const [mappingFor, setMappingFor] = useState<string | null>(null);
  const [busyDelete, setBusyDelete] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const update = (id: string, patch: Partial<Staged>) => setStaged((s) => s.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const addFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files).filter((f) => /\.(xlsx|xls|xlsm|xlsb)$/i.test(f.name));
      const rejected = Array.from(files).length - list.length;
      if (rejected) alert(`${rejected} file(s) skipped – only .xlsx / .xls files are supported.`);
      for (const file of list) {
        const id = uid();
        setStaged((s) => [...s, { id, file, status: 'parsing', sheets: [], headers: [], mapping: {}, skipExisting: false }]);
        try {
          const buf = await file.arrayBuffer();
          const sheets = await parseInWorker(id, buf);
          const headers = Array.from(new Set(sheets.flatMap((s) => s.headers)));
          const hs = new Set(headers);
          const known: FieldMap = {};
          for (const [k, cols] of Object.entries(settings.fieldMap)) {
            const present = cols.filter((c) => hs.has(c));
            if (present.length) known[k] = present.slice(0, 1);
          }
          const mapping = { ...autoDetectMapping(headers), ...known };
          if (!sheets.length || !sheets.some((s) => s.rows.length)) update(id, { status: 'error', error: 'No data rows found in the workbook.' });
          else update(id, { status: 'ready', sheets, headers, mapping });
        } catch (e) {
          update(id, { status: 'error', error: e instanceof Error ? e.message : String(e) });
        }
      }
    },
    [settings.fieldMap],
  );

  // validation per staged file (duplicates also checked against files staged before it)
  const validations = useMemo(() => {
    const out = new Map<string, { report: ValidationReport; dateColumns: string[]; keys: (string | null)[] }>();
    const seen = new Set(existingKeys);
    for (const s of staged) {
      if (s.status !== 'ready' && s.status !== 'importing') continue;
      const rows = s.sheets.flatMap((sh) => sh.rows);
      const v = validateSheetData({
        headers: s.headers,
        rows,
        fieldMap: s.mapping,
        settings,
        existingKeys: seen,
        sheets: s.sheets.map((sh) => ({ name: sh.name, rows: sh.rows.length, headerRow: sh.headerRow })),
        blankHeaders: s.sheets.flatMap((sh) => sh.blankHeaders),
        duplicateHeaders: s.sheets.flatMap((sh) => sh.duplicateHeaders),
      });
      out.set(s.id, v);
      v.keys.forEach((k) => k && seen.add(k));
    }
    return out;
  }, [staged, existingKeys, settings]);

  const importOne = async (s: Staged) => {
    const v = validations.get(s.id);
    if (!v) return;
    update(s.id, { status: 'importing', progress: 'Preparing…' });
    try {
      const meta: UploadMeta = {
        id: uid(),
        fileName: s.file.name,
        fileSize: s.file.size,
        uploadedAt: new Date().toISOString(),
        rowCount: 0,
        columns: s.headers,
        dateColumns: v.dateColumns,
        validation: v.report,
      };
      const records: RawRecord[] = [];
      let idx = 0;
      for (const sh of s.sheets) {
        for (const r of sh.rows) {
          const key = v.keys[idx++];
          if (s.skipExisting && key && existingKeys.has(key)) continue;
          records.push({ uploadId: meta.id, sheet: sh.name, row: r.row, data: r.data as Record<string, CellValue> });
        }
      }
      meta.rowCount = records.length;
      await addUpload(meta, records, s.file, s.mapping, (d, t) => update(s.id, { progress: `Saving ${d.toLocaleString()} / ${t.toLocaleString()} rows` }));
      update(s.id, { status: 'done', progress: `${records.length.toLocaleString()} rows imported` });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
      update(s.id, { status: 'ready', error: `Import failed: ${msg}`, progress: undefined });
    }
  };

  const importAll = async () => {
    for (const s of staged.filter((x) => x.status === 'ready')) await importOne(s);
  };

  const contributions = useMemo(() => {
    const uniq = new Map<string, number>();
    incidents.forEach((i) => uniq.set(i.uploadId, (uniq.get(i.uploadId) ?? 0) + 1));
    const rows = new Map<string, number>();
    allRows.forEach((i) => rows.set(i.uploadId, (rows.get(i.uploadId) ?? 0) + 1));
    return { uniq, rows };
  }, [incidents, allRows]);

  const onDelete = async (u: UploadMeta) => {
    if (!confirm(`Remove "${u.fileName}" and its ${u.rowCount.toLocaleString()} records from the master dataset?`)) return;
    setBusyDelete(u.id);
    try {
      await deleteUpload(u);
    } catch (e) {
      alert(`Delete failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusyDelete(null);
    }
  };

  const onDeleteAll = async () => {
    const total = uploads.reduce((n, u) => n + u.rowCount, 0);
    if (!confirm(`Remove ALL ${uploads.length} uploaded file(s) and their ${total.toLocaleString()} records? This cannot be undone.`)) return;
    setBusyDelete('*');
    try {
      for (const u of [...uploads]) await deleteUpload(u);
    } catch (e) {
      alert(`Delete failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusyDelete(null);
    }
  };

  const downloadOriginal = async (u: UploadMeta) => {
    const blob = await store.downloadOriginal(u);
    if (!blob) return alert('The original file is not available for this upload.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = u.fileName;
    a.click();
  };

  const readyCount = staged.filter((s) => s.status === 'ready').length;
  const mappingStaged = staged.find((s) => s.id === mappingFor);

  return (
    <div>
      <PageHeader
        title="Excel Upload & Consolidation"
        subtitle={`Upload any number of .xlsx/.xls files. All records are consolidated into one master dataset (${mode === 'supabase' ? 'stored in Supabase' : 'stored in this browser'}); duplicates are detected by ${settings.uniqueKeys.map((k) => CANONICAL_FIELDS.find((f) => f.key === k)?.label ?? k).join(' + ')}.`}
      />

      <Card className="mb-6">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            void addFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={`m-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${drag ? 'border-accent-400 bg-accent-50' : 'border-slate-200 hover:border-accent-400 hover:bg-slate-50'}`}
        >
          <UploadCloud size={34} className="text-accent-500" />
          <div className="mt-2 text-sm font-medium text-navy-900">Drop Excel files here or click to browse</div>
          <div className="mt-1 text-xs text-slate-500">XLSX / XLS · multiple files · every column (incl. new, blank and duplicate-named columns) is preserved</div>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".xlsx,.xls,.xlsm,.xlsb"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {staged.length > 0 && (
          <div className="border-t border-slate-100 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-navy-900">Validation & import queue</h3>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setStaged((s) => s.filter((x) => x.status === 'importing'))}>
                  Clear queue
                </Button>
                <Button size="sm" variant="primary" disabled={!readyCount} onClick={() => void importAll()}>
                  Import {readyCount} file{readyCount === 1 ? '' : 's'}
                </Button>
              </div>
            </div>
            <div className="space-y-3">
              {staged.map((s) => (
                <StagedRow
                  key={s.id}
                  s={s}
                  v={validations.get(s.id)?.report}
                  onRemove={() => setStaged((x) => x.filter((y) => y.id !== s.id))}
                  onMap={() => setMappingFor(s.id)}
                  onImport={() => void importOne(s)}
                  onSkip={(b) => update(s.id, { skipExisting: b })}
                />
              ))}
            </div>
          </div>
        )}
      </Card>

      <Section title="Upload history" subtitle="Removing a file deletes it and all its records from the master dataset.">
        <Card className="p-4">
          {uploads.length > 0 && (
            <div className="mb-3 flex justify-end">
              <Button size="sm" variant="danger" disabled={busyDelete !== null} onClick={() => void onDeleteAll()}>
                <Trash2 size={13} /> {busyDelete === '*' ? 'Removing…' : `Remove all uploads (${uploads.length})`}
              </Button>
            </div>
          )}
          <DataTable
            rows={[...uploads].reverse()}
            pageSize={15}
            columns={[
              { key: 'file', header: 'File', value: (u) => u.fileName, render: (u) => <span className="flex items-center gap-2 font-medium text-navy-900"><FileSpreadsheet size={15} className="text-emerald-600" />{u.fileName}</span> },
              { key: 'at', header: 'Uploaded', value: (u) => u.uploadedAt, render: (u) => new Date(u.uploadedAt).toLocaleString() },
              { key: 'sheets', header: 'Sheets', value: (u) => u.validation?.sheets?.length ?? 0 },
              { key: 'cols', header: 'Columns', align: 'right', value: (u) => u.columns.length },
              { key: 'rows', header: 'Records', align: 'right', value: (u) => u.rowCount, render: (u) => u.rowCount.toLocaleString() },
              { key: 'uniq', header: 'Unique (active)', align: 'right', value: (u) => contributions.uniq.get(u.id) ?? 0, render: (u) => (contributions.uniq.get(u.id) ?? 0).toLocaleString() },
              { key: 'dup', header: 'Superseded / dup.', align: 'right', value: (u) => (contributions.rows.get(u.id) ?? 0) - (contributions.uniq.get(u.id) ?? 0) },
              {
                key: 'issues',
                header: 'Validation',
                render: (u) => <IssueBadges v={u.validation} />,
              },
              {
                key: 'act',
                header: '',
                render: (u) => (
                  <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                    <Button size="sm" variant="ghost" onClick={() => setDetail(u)} title="Validation details"><Info size={13} /></Button>
                    {u.storagePath && <Button size="sm" variant="ghost" onClick={() => void downloadOriginal(u)} title="Download original file"><Download size={13} /></Button>}
                    <Button size="sm" variant="danger" disabled={busyDelete === u.id} onClick={() => void onDelete(u)} title="Remove file and records"><Trash2 size={13} /></Button>
                  </div>
                ),
              },
            ]}
          />
          <div className="mt-3 flex gap-6 border-t border-slate-100 pt-3 text-xs text-slate-500">
            <span>Files: <b className="text-slate-800">{uploads.length}</b></span>
            <span>Total records: <b className="text-slate-800">{allRows.length.toLocaleString()}</b></span>
            <span>Unique incidents: <b className="text-slate-800">{incidents.length.toLocaleString()}</b></span>
            <span>Duplicate records: <b className="text-slate-800">{(allRows.length - incidents.length).toLocaleString()}</b></span>
          </div>
        </Card>
      </Section>

      {detail && (
        <Modal open onClose={() => setDetail(null)} title={`Validation – ${detail.fileName}`} wide>
          <ValidationDetail v={detail.validation} columns={detail.columns} />
        </Modal>
      )}
      {mappingStaged && (
        <MappingModal
          s={mappingStaged}
          onClose={() => setMappingFor(null)}
          onSave={(m) => {
            update(mappingStaged.id, { mapping: m });
            setMappingFor(null);
          }}
        />
      )}
    </div>
  );
}

function IssueBadges({ v }: { v?: ValidationReport }) {
  if (!v) return null;
  const invalidDates = v.invalidDates.reduce((a, b) => a + b.invalidCount, 0);
  const invalidDur = v.invalidDurations.reduce((a, b) => a + b.invalidCount, 0);
  const items: { t: string; tone: 'red' | 'amber' | 'slate' }[] = [];
  if (v.missingColumns.length) items.push({ t: `${v.missingColumns.length} missing cols`, tone: 'amber' });
  if (invalidDates) items.push({ t: `${invalidDates} invalid dates`, tone: 'red' });
  if (invalidDur) items.push({ t: `${invalidDur} invalid durations`, tone: 'red' });
  if (v.duplicatesWithinFile) items.push({ t: `${v.duplicatesWithinFile} dup in file`, tone: 'amber' });
  if (v.duplicatesExisting) items.push({ t: `${v.duplicatesExisting} already loaded`, tone: 'amber' });
  if (v.duplicateHeaders.length) items.push({ t: `${v.duplicateHeaders.length} dup headers`, tone: 'slate' });
  if (v.blankHeaders.length) items.push({ t: `${v.blankHeaders.length} blank headers`, tone: 'slate' });
  if (!items.length) return <Badge tone="green"><CheckCircle2 size={11} /> Clean</Badge>;
  return <div className="flex flex-wrap gap-1">{items.map((i) => <Badge key={i.t} tone={i.tone}>{i.t}</Badge>)}</div>;
}

function StagedRow({ s, v, onRemove, onMap, onImport, onSkip }: { s: Staged; v?: ValidationReport; onRemove: () => void; onMap: () => void; onImport: () => void; onSkip: (b: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const rows = s.sheets.reduce((a, b) => a + b.rows.length, 0);
  return (
    <div className="rounded-lg border border-slate-200">
      <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
        <FileSpreadsheet size={18} className="text-emerald-600" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-navy-900">{s.file.name}</div>
          <div className="text-xs text-slate-500">
            {fmtSize(s.file.size)}
            {s.status !== 'parsing' && s.status !== 'error' && ` · ${s.sheets.length} sheet(s) · ${rows.toLocaleString()} rows · ${s.headers.length} columns`}
          </div>
        </div>
        {s.status === 'parsing' && <Spinner label="Reading workbook…" />}
        {s.status === 'error' && <Badge tone="red"><AlertTriangle size={11} /> {s.error}</Badge>}
        {(s.status === 'ready' || s.status === 'importing' || s.status === 'done') && v && <IssueBadges v={v} />}
        {s.status === 'importing' && <Spinner label={s.progress} />}
        {s.status === 'done' && <Badge tone="green"><CheckCircle2 size={11} /> {s.progress}</Badge>}
        {s.status === 'ready' && (
          <>
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <input type="checkbox" checked={s.skipExisting} onChange={(e) => onSkip(e.target.checked)} /> Skip rows already loaded
            </label>
            <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)}>{open ? 'Hide' : 'Details'}</Button>
            <Button size="sm" onClick={onMap}>Column mapping</Button>
            <Button size="sm" variant="primary" onClick={onImport}>Import</Button>
          </>
        )}
        {s.status !== 'importing' && (
          <button onClick={onRemove} className="rounded p-1 text-slate-400 hover:bg-slate-100"><X size={15} /></button>
        )}
      </div>
      {s.error && s.status === 'ready' && <div className="border-t border-red-100 bg-red-50 px-3 py-2 text-xs text-red-700">{s.error}</div>}
      {open && v && (
        <div className="border-t border-slate-100 p-3">
          <ValidationDetail v={v} columns={s.headers} />
        </div>
      )}
    </div>
  );
}

function ValidationDetail({ v, columns }: { v: ValidationReport; columns: string[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
      <div>
        <h4 className="mb-1 text-xs font-semibold uppercase text-slate-500">Sheets</h4>
        <ul className="text-xs text-slate-700">
          {v.sheets.map((s) => <li key={s.name}>{s.name}: {s.rows.toLocaleString()} rows (header row {s.headerRow})</li>)}
        </ul>
        <h4 className="mb-1 mt-3 text-xs font-semibold uppercase text-slate-500">Missing standard columns</h4>
        {v.missingColumns.length ? <div className="flex flex-wrap gap-1">{v.missingColumns.map((m) => <Badge key={m} tone="amber">{m}</Badge>)}</div> : <div className="text-xs text-emerald-700">All standard columns resolved</div>}
        <h4 className="mb-1 mt-3 text-xs font-semibold uppercase text-slate-500">Duplicates</h4>
        <div className="text-xs text-slate-700">
          {v.duplicatesWithinFile.toLocaleString()} repeated incident key(s) inside this file · {v.duplicatesExisting.toLocaleString()} already present in the master dataset · {v.blankIncidentNumbers.toLocaleString()} rows with blank incident key (cannot be de-duplicated)
        </div>
        <h4 className="mb-1 mt-3 text-xs font-semibold uppercase text-slate-500">Header handling</h4>
        <div className="text-xs text-slate-700">
          Duplicate headers preserved as: {v.duplicateHeaders.length ? v.duplicateHeaders.join(', ') : 'none'}<br />
          Blank headers named: {v.blankHeaders.length ? v.blankHeaders.join(', ') : 'none'}<br />
          Empty columns kept: {v.emptyColumns.length ? v.emptyColumns.join(', ') : 'none'}
        </div>
      </div>
      <div>
        <h4 className="mb-1 text-xs font-semibold uppercase text-slate-500">Invalid date/time values</h4>
        {v.invalidDates.length === 0 ? <div className="text-xs text-emerald-700">None</div> : v.invalidDates.map((d) => <IssueLine key={d.column} {...d} />)}
        <h4 className="mb-1 mt-3 text-xs font-semibold uppercase text-slate-500">Invalid duration values</h4>
        {v.invalidDurations.length === 0 ? <div className="text-xs text-emerald-700">None</div> : v.invalidDurations.map((d) => <IssueLine key={d.column} {...d} />)}
        <h4 className="mb-1 mt-3 text-xs font-semibold uppercase text-slate-500">Columns ({columns.length})</h4>
        <div className="scroll-thin max-h-40 overflow-auto text-xs text-slate-600">{columns.join(' · ')}</div>
      </div>
    </div>
  );
}

function IssueLine({ column, invalidCount, samples }: { column: string; invalidCount: number; samples: string[] }) {
  return (
    <div className="mb-1 text-xs">
      <span className="font-medium text-slate-800">{column}</span>: <span className="text-red-700">{invalidCount.toLocaleString()} invalid</span>
      <span className="text-slate-500"> — e.g. {samples.map((s) => `“${s}”`).join(', ')}</span>
    </div>
  );
}

function MappingModal({ s, onClose, onSave }: { s: Staged; onClose: () => void; onSave: (m: FieldMap) => void }) {
  const [m, setM] = useState<FieldMap>(s.mapping);
  const opts = [{ value: '', label: '— not mapped —' }, ...s.headers.map((h) => ({ value: h, label: h }))];
  const sample = (col: string) => {
    for (const sh of s.sheets) for (const r of sh.rows.slice(0, 50)) if (r.data[col] !== null && r.data[col] !== undefined && r.data[col] !== '') return String(r.data[col]);
    return '';
  };
  return (
    <Modal open onClose={onClose} title={`Column mapping – ${s.file.name}`} wide>
      <p className="mb-3 text-xs text-slate-500">
        Map this file's columns to the analytical fields. Unmapped columns are still stored and visible in the Explorer and exports. Mappings are remembered for future uploads.
      </p>
      <div className="scroll-thin grid max-h-[60vh] grid-cols-1 gap-x-6 gap-y-1.5 overflow-auto md:grid-cols-2">
        {CANONICAL_FIELDS.map((f) => {
          const cur = m[f.key]?.[0] ?? '';
          return (
            <div key={f.key} className="flex items-center gap-2 border-b border-slate-50 py-1">
              <div className="w-48 shrink-0 text-xs font-medium text-slate-700">
                {f.label} {f.standard && <span className="text-amber-600">*</span>}
              </div>
              <select
                value={cur}
                onChange={(e) => setM((x) => {
                  const n = { ...x };
                  if (e.target.value) n[f.key] = [e.target.value];
                  else delete n[f.key];
                  return n;
                })}
                className={`min-w-0 flex-1 rounded-md border px-2 py-1 text-xs ${cur ? 'border-accent-400' : 'border-slate-200 text-slate-400'}`}
              >
                {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <div className="w-28 truncate text-[11px] text-slate-400" title={cur ? sample(cur) : ''}>{cur ? sample(cur) : ''}</div>
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={() => setM(autoDetectMapping(s.headers))}>Auto-detect</Button>
        <Button variant="primary" onClick={() => onSave(m)}>Apply mapping</Button>
      </div>
    </Modal>
  );
}
