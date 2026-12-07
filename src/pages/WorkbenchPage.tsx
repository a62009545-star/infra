import { ChevronDown, Columns3, Download, FilterX, FunctionSquare, Search, Sigma, Table2, TableProperties } from 'lucide-react';
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { exportCsv, stamp } from '../lib/export';
import type { CalcColumn, PivotConfig, SavedFormula, WorkbenchSettings } from '../lib/types';
import { buildColumns, exportSheet, formatCell, makeFilter, sortKey, WbTable, type ColumnFilter, type WbColumn } from '../lib/workbench';
import { activeFilterCount, useData } from '../store/DataContext';
import { RequireData } from '../components/shared';
import { Badge, Button, Card, PageHeader, Tabs, useClickOutside } from '../components/ui';
import { CalcColumnModal } from './workbench/CalcColumnModal';
import { FormulaSheet } from './workbench/FormulaSheet';
import { PivotPanel } from './workbench/PivotPanel';
import { SheetGrid, type SortState } from './workbench/SheetGrid';

type Tab = 'sheet' | 'formulas' | 'pivot';

export default function WorkbenchPage() {
  const { filtered, uploads, settings, updateSettings, filters: globalFilters } = useData();
  const [tab, setTab] = useState<Tab>('sheet');
  const rawCols = useMemo(() => Array.from(new Set(uploads.flatMap((u) => u.columns))), [uploads]);
  const wb = settings.workbench;
  const columns = useMemo(() => buildColumns(rawCols, settings), [rawCols, settings]);
  const table = useMemo(() => new WbTable(filtered, columns), [filtered, columns]);
  const columnNames = useMemo(() => columns.map((c) => c.name), [columns]);

  // sheet state
  const [hidden, setHidden] = useState<Set<string> | null>(null);
  const [colFilters, setColFilters] = useState<Record<string, ColumnFilter>>({});
  const [sort, setSort] = useState<SortState | null>(null);
  const [find, setFind] = useState('');
  const findQ = useDeferredValue(find.trim().toLowerCase());
  const [editing, setEditing] = useState<CalcColumn | null | 'new'>(null);
  const [colsOpen, setColsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const colRef = useRef<HTMLDivElement>(null);
  const expRef = useRef<HTMLDivElement>(null);
  useClickOutside(colRef, () => setColsOpen(false));
  useClickOutside(expRef, () => setExportOpen(false));

  // default visible columns: mapped/derived essentials + all calculated columns; raw columns can be shown from the chooser
  const defaultHidden = useMemo(() => {
    const keep = new Set(['Incident Number', 'Analysis Date', 'Circle', 'Region', 'Domain', 'Site', 'Node Name', 'Category', 'Impact (SA/NSA)', 'Status', 'Status Class', 'Resolution Hours', 'Uptime Hours', 'Vendor', 'Reopen Count (numeric)']);
    // prefer the mapped variant ("Circle (mapped)") when an original column of the same name only covers some files
    const names = new Set(columns.map((c) => c.name));
    const show = new Set<string>();
    keep.forEach((k) => show.add(names.has(`${k} (mapped)`) ? `${k} (mapped)` : k));
    return new Set(columns.filter((c) => c.kind !== 'calc' && !show.has(c.name)).map((c) => c.name));
  }, [columns]);
  const hiddenSet = hidden ?? defaultHidden;
  const visible = useMemo(() => columns.filter((c) => !hiddenSet.has(c.name)), [columns, hiddenSet]);

  const order = useMemo(() => {
    let idx = Array.from({ length: table.rowCount }, (_, i) => i);
    for (const [name, f] of Object.entries(colFilters)) {
      const col = table.byName.get(name.toLowerCase());
      const arr = table.column(name);
      if (!col || !arr) continue;
      const test = makeFilter(f, col.format);
      idx = idx.filter((i) => test(arr[i]));
    }
    if (findQ) {
      const arrs = visible.map((c) => ({ c, a: table.column(c.name) ?? [] }));
      idx = idx.filter((i) => arrs.some(({ c, a }) => a[i] !== null && formatCell(a[i], c.format).toLowerCase().includes(findQ)));
    }
    if (sort) {
      const arr = table.column(sort.col);
      if (arr) {
        const keys = arr.map(sortKey);
        const dir = sort.dir === 'asc' ? 1 : -1;
        idx.sort((x, y) => {
          const a = keys[x];
          const b = keys[y];
          if (a[0] === 3 || b[0] === 3) return a[0] - b[0]; // blanks always last
          if (a[0] !== b[0]) return (a[0] - b[0]) * dir;
          return (typeof a[1] === 'number' ? (a[1] as number) - (b[1] as number) : String(a[1]).localeCompare(String(b[1]), undefined, { numeric: true })) * dir;
        });
      }
    }
    return idx;
  }, [table, colFilters, findQ, sort, visible]);

  const saveWb = (patch: Partial<WorkbenchSettings>) => updateSettings({ workbench: { ...settings.workbench, ...patch } });

  const saveCalc = async (c: CalcColumn) => {
    const exists = wb.calcColumns.some((x) => x.id === c.id);
    const prev = wb.calcColumns.find((x) => x.id === c.id);
    await saveWb({ calcColumns: exists ? wb.calcColumns.map((x) => (x.id === c.id ? c : x)) : [...wb.calcColumns, c] });
    if (prev && prev.name !== c.name) {
      setColFilters(({ [prev.name]: _drop, ...rest }) => rest);
      if (sort?.col === prev.name) setSort(null);
    }
    if (hidden) setHidden(new Set([...hidden].filter((h) => h !== c.name)));
    setEditing(null);
  };
  const deleteCalc = async (col: WbColumn | CalcColumn) => {
    const name = col.name;
    const dependants = wb.calcColumns.filter((c) => c.name !== name && new RegExp(`\\[@?\\[?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]`, 'i').test(c.formula));
    if (!confirm(`Delete calculated column "${name}"?${dependants.length ? `\n\nThese columns reference it and will show #REF!: ${dependants.map((d) => d.name).join(', ')}` : ''}`)) return;
    await saveWb({ calcColumns: wb.calcColumns.filter((c) => c.name !== name) });
    setColFilters(({ [name]: _drop, ...rest }) => rest);
    if (sort?.col === name) setSort(null);
    setEditing(null);
  };

  const nFilters = Object.keys(colFilters).length;
  const scopeLabel = `${order.length.toLocaleString()} rows (global filters${activeFilterCount(globalFilters) ? ' applied' : ': none'}${nFilters ? `, ${nFilters} sheet column filter(s)` : ''}${findQ ? ', find' : ''})`;

  const doExport = (kind: 'xlsx' | 'formulas' | 'csv') => {
    setExportOpen(false);
    const name = `workbench-${stamp()}`;
    if (kind === 'csv') {
      exportCsv(name, [{ title: 'Workbench', headers: visible.map((c) => c.name), rows: order.map((i) => visible.map((c) => formatCell((table.column(c.name) ?? [])[i], c.format))) }]);
    } else exportSheet(name, table, visible, order, kind === 'formulas');
  };

  return (
    <RequireData>
      <PageHeader
        title="Data Workbench"
        subtitle="Work with the uploaded data like a spreadsheet: filter, sort, calculated columns with Excel formulas, formula sheet and pivot tables. Original uploaded values are never modified."
        actions={
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'sheet', label: 'Sheet' },
              { value: 'formulas', label: 'Formulas' },
              { value: 'pivot', label: 'Pivot table' },
            ]}
          />
        }
      />

      {tab === 'sheet' && (
        <>
          <Card className="mb-3 flex flex-wrap items-center gap-2 p-2.5">
            <Button variant="primary" onClick={() => setEditing('new')}>
              <FunctionSquare size={14} /> Insert calculated column
            </Button>
            <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5">
              <Search size={14} className="text-slate-400" />
              <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find in visible columns…" className="w-full text-sm outline-none" />
            </div>
            <div className="relative" ref={colRef}>
              <Button onClick={() => setColsOpen((o) => !o)}>
                <Columns3 size={14} /> Columns ({visible.length}/{columns.length})
              </Button>
              {colsOpen && (
                <div className="absolute right-0 z-40 mt-1 w-80 rounded-lg border border-slate-200 bg-white p-2 shadow-xl">
                  <div className="mb-1 flex justify-between px-1 text-xs">
                    <button className="text-accent-500 hover:underline" onClick={() => setHidden(new Set())}>Show all</button>
                    <button className="text-slate-500 hover:underline" onClick={() => setHidden(null)}>Default</button>
                  </div>
                  <div className="scroll-thin max-h-96 overflow-auto">
                    {(['calc', 'derived', 'field', 'raw'] as const).map((k) => {
                      const cs = columns.filter((c) => c.kind === k);
                      if (!cs.length) return null;
                      return (
                        <div key={k} className="mb-1">
                          <div className="px-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            {{ calc: 'Calculated (fx)', derived: 'Standardized values', field: 'Mapped fields', raw: 'Original Excel columns' }[k]}
                          </div>
                          {cs.map((c) => (
                            <label key={c.name} className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-slate-50">
                              <input
                                type="checkbox"
                                checked={!hiddenSet.has(c.name)}
                                onChange={(e) => {
                                  const n = new Set(hiddenSet);
                                  if (e.target.checked) n.delete(c.name);
                                  else n.add(c.name);
                                  setHidden(n);
                                }}
                              />
                              <span className="truncate">{c.name}</span>
                            </label>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            {(nFilters > 0 || sort) && (
              <Button onClick={() => { setColFilters({}); setSort(null); }}>
                <FilterX size={14} /> Clear sort & filters{nFilters ? ` (${nFilters})` : ''}
              </Button>
            )}
            <div className="relative" ref={expRef}>
              <Button onClick={() => setExportOpen((o) => !o)}>
                <Download size={14} /> Export <ChevronDown size={12} />
              </Button>
              {exportOpen && (
                <div className="absolute right-0 z-40 mt-1 w-72 rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
                  <ExportItem icon={<Table2 size={14} />} title="Excel – values" desc="Visible columns and rows as shown" onClick={() => doExport('xlsx')} />
                  <ExportItem icon={<Sigma size={14} />} title="Excel – with live formulas" desc="Calculated columns written as real Excel formulas (AutoFilter on)" onClick={() => doExport('formulas')} />
                  <ExportItem icon={<TableProperties size={14} />} title="CSV" desc="Formatted values" onClick={() => doExport('csv')} />
                </div>
              )}
            </div>
          </Card>
          {Object.keys(colFilters).length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {Object.entries(colFilters).map(([name, f]) => (
                <Badge key={name} tone="blue">
                  {name}: {f.cond ? `${f.cond.op} ${f.cond.a ?? ''}${f.cond.b ? `–${f.cond.b}` : ''}` : ''}{f.values ? `${f.cond ? ' · ' : ''}${f.values.length} value(s)` : ''}
                  <button className="ml-1" onClick={() => setColFilters(({ [name]: _d, ...rest }) => rest)}>×</button>
                </Badge>
              ))}
            </div>
          )}
          {table.calcErrors.size > 0 && (
            <div className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {[...table.calcErrors.entries()].map(([n, e]) => <div key={n}>Column “{n}”: {e}</div>)}
            </div>
          )}
          <Card className="h-[calc(100vh-280px)] min-h-[420px] overflow-hidden">
            <SheetGrid
              table={table}
              columns={visible}
              order={order}
              filters={colFilters}
              onFilter={(col, f) => setColFilters(({ [col]: _drop, ...rest }) => (f ? { ...rest, [col]: f } : rest))}
              sort={sort}
              onSort={setSort}
              onHide={(col) => setHidden(new Set([...hiddenSet, col]))}
              onEditCalc={(c) => setEditing(c.calc!)}
              onDeleteCalc={(c) => void deleteCalc(c)}
            />
          </Card>
          <p className="mt-2 text-[11px] text-slate-500">
            Click and drag to select cells (status bar shows Sum / Average / Count like Excel) · Shift+click extends · Ctrl+C copies to paste into Excel · click a column letter to select the column · double-click a row number to open the incident · drag a header edge to resize. ◆ mapped field · ● standardized value · <b>fx</b> calculated column.
          </p>
        </>
      )}

      {tab === 'formulas' && (
        <FormulaSheet table={table} indexes={order} columnNames={columnNames} saved={wb.formulas} onSave={(f: SavedFormula[]) => saveWb({ formulas: f })} scopeLabel={scopeLabel} />
      )}
      {tab === 'pivot' && <PivotPanel table={table} indexes={order} columnNames={columnNames} saved={wb.pivots} onSave={(p: PivotConfig[]) => saveWb({ pivots: p })} scopeLabel={scopeLabel} />}

      {editing !== null && (
        <CalcColumnModal
          initial={editing === 'new' ? null : editing}
          table={table}
          columnNames={columnNames}
          onClose={() => setEditing(null)}
          onSave={(c) => void saveCalc(c)}
          onDelete={editing !== 'new' ? () => void deleteCalc(editing) : undefined}
        />
      )}
    </RequireData>
  );
}

function ExportItem({ icon, title, desc, onClick }: { icon: React.ReactNode; title: string; desc: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-slate-50">
      <span className="mt-0.5 text-accent-500">{icon}</span>
      <span>
        <span className="block text-sm font-medium text-navy-900">{title}</span>
        <span className="block text-[11px] text-slate-500">{desc}</span>
      </span>
    </button>
  );
}
