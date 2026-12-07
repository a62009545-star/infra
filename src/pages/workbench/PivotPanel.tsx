import { Plus, Save, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { exportXlsx, stamp } from '../../lib/export';
import type { PivotAgg, PivotConfig } from '../../lib/types';
import { AGG_LABEL, computePivot, type WbTable } from '../../lib/workbench';
import { ChartCard, colorFor, VBar } from '../../components/charts';
import { useDrill } from '../../components/Drill';
import { Button, Card, Note, Tabs } from '../../components/ui';

function defaultConfig(names: string[]): PivotConfig {
  const pick = (...c: string[]) => c.find((x) => names.includes(x));
  const row = pick('Circle (mapped)', 'Circle', 'Domain (mapped)', 'Domain') ?? names[0];
  return { id: '', name: '', rows: row ? [row] : [], column: pick('Impact (SA/NSA)') ?? null, values: [{ column: '', agg: 'count' }], showAs: 'value' };
}

const fmt = (v: number | null, pct: boolean) => (v === null ? '' : pct ? `${(v * 100).toFixed(1)}%` : Number.isInteger(v) ? v.toLocaleString() : v.toLocaleString(undefined, { maximumFractionDigits: 2 }));

export function PivotPanel({
  table,
  indexes,
  columnNames,
  saved,
  onSave,
  scopeLabel,
}: {
  table: WbTable;
  indexes: number[];
  columnNames: string[];
  saved: PivotConfig[];
  onSave: (p: PivotConfig[]) => Promise<void>;
  scopeLabel: string;
}) {
  const { openList } = useDrill();
  const [cfg, setCfg] = useState<PivotConfig>(() => defaultConfig(columnNames));
  const [view, setView] = useState<'table' | 'chart'>('table');
  useEffect(() => {
    // drop references to columns that no longer exist
    setCfg((c) => ({
      ...c,
      rows: c.rows.filter((r) => columnNames.includes(r)),
      column: c.column && columnNames.includes(c.column) ? c.column : null,
      values: c.values.filter((v) => !v.column || columnNames.includes(v.column)),
    }));
  }, [columnNames]);

  const result = useMemo(() => (cfg.rows.length && cfg.values.length ? computePivot(table, indexes, cfg) : null), [table, indexes, cfg]);
  const nv = cfg.values.length;
  const colHeads = result ? (result.colKeys.length ? [...result.colKeys, 'Total'] : ['Total']) : [];
  const colOffset = (ci: number) => (result && result.colKeys.length ? ci : result ? result.colKeys.length : 0);
  const grand = result ? result.totals[result.colKeys.length] : [];

  const display = (v: number | null, vi: number, rowTotal: number | null): string => {
    if (cfg.showAs === 'pctTotal' && v !== null && grand[vi]) return fmt(v / grand[vi]!, true);
    if (cfg.showAs === 'pctRow' && v !== null && rowTotal) return fmt(v / rowTotal, true);
    return fmt(v, false);
  };
  const valueLabel = (i: number) => {
    const v = cfg.values[i];
    return `${AGG_LABEL[v.agg]} of ${v.column || 'rows'}`;
  };

  const savePivot = async () => {
    const name = prompt('Save pivot as:', cfg.name || `${cfg.rows.join(' / ')} pivot`);
    if (!name) return;
    const id = cfg.id && saved.some((p) => p.id === cfg.id && p.name === name) ? cfg.id : `p${Date.now()}`;
    const next = { ...cfg, id, name };
    setCfg(next);
    await onSave([...saved.filter((p) => p.id !== id), next]);
  };

  const exportPivot = () => {
    if (!result) return;
    const headers = [...cfg.rows, ...colHeads.flatMap((h) => cfg.values.map((_, vi) => (nv > 1 || result.colKeys.length ? `${h} – ${valueLabel(vi)}` : valueLabel(vi))))];
    const rows = result.rowKeys.map((rk, ri) => [...rk, ...colHeads.flatMap((_, ci) => cfg.values.map((__, vi) => { const v = result.cells[ri][colOffset(ci)][vi]; return display(v, vi, result.cells[ri][result.colKeys.length][vi]); }))]);
    rows.push([...cfg.rows.map((_, i) => (i === 0 ? 'Grand Total' : '')), ...colHeads.flatMap((_, ci) => cfg.values.map((__, vi) => display(result.totals[colOffset(ci)][vi], vi, grand[vi])))]);
    exportXlsx(`pivot-${stamp()}`, [{ title: cfg.name || 'Pivot', headers, rows }], [['Rows', cfg.rows.join(', ')], ['Columns', cfg.column ?? '—'], ['Values', cfg.values.map((_, i) => valueLabel(i)).join(', ')], ['Scope', scopeLabel]]);
  };

  const chartData = useMemo(() => {
    if (!result) return { data: [], series: [] as string[] };
    const series = result.colKeys.length ? result.colKeys.slice(0, 8) : [valueLabel(0)];
    const data = result.rowKeys.slice(0, 40).map((rk, ri) => {
      const row: Record<string, string | number | null> = { label: rk.join(' / ') };
      if (result.colKeys.length) series.forEach((s, si) => (row[s] = result.cells[ri][si][0]));
      else row[series[0]] = result.cells[ri][result.colKeys.length][0];
      return row;
    });
    return { data, series };
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps

  const sel = 'w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs';
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-4">
      <Card className="h-fit p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-navy-900">PivotTable fields</h3>
          <Button size="sm" variant="ghost" onClick={() => setCfg(defaultConfig(columnNames))}>Reset</Button>
        </div>
        {saved.length > 0 && (
          <div className="mb-3">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Saved pivots</div>
            <div className="flex flex-wrap gap-1">
              {saved.map((p) => (
                <span key={p.id} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${cfg.id === p.id ? 'border-navy-800 bg-navy-900 text-white' : 'border-slate-200 text-slate-700'}`}>
                  <button onClick={() => setCfg(p)}>{p.name}</button>
                  <button onClick={() => confirm(`Delete saved pivot "${p.name}"?`) && void onSave(saved.filter((x) => x.id !== p.id))} className="opacity-60 hover:opacity-100"><X size={10} /></button>
                </span>
              ))}
            </div>
          </div>
        )}
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Rows</div>
        {cfg.rows.map((r, i) => (
          <div key={i} className="mb-1.5 flex gap-1">
            <select value={r} onChange={(e) => setCfg({ ...cfg, rows: cfg.rows.map((x, j) => (j === i ? e.target.value : x)) })} className={sel}>
              {columnNames.map((c) => <option key={c}>{c}</option>)}
            </select>
            <button onClick={() => setCfg({ ...cfg, rows: cfg.rows.filter((_, j) => j !== i) })} className="rounded p-1 text-slate-400 hover:bg-slate-100"><Trash2 size={13} /></button>
          </div>
        ))}
        {cfg.rows.length < 3 && <Button size="sm" variant="ghost" onClick={() => setCfg({ ...cfg, rows: [...cfg.rows, columnNames[0]] })}><Plus size={12} /> Add row field</Button>}

        <div className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Columns</div>
        <select value={cfg.column ?? ''} onChange={(e) => setCfg({ ...cfg, column: e.target.value || null })} className={sel}>
          <option value="">(none)</option>
          {columnNames.map((c) => <option key={c}>{c}</option>)}
        </select>

        <div className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Values</div>
        {cfg.values.map((v, i) => (
          <div key={i} className="mb-1.5 flex gap-1">
            <select value={v.agg} onChange={(e) => setCfg({ ...cfg, values: cfg.values.map((x, j) => (j === i ? { ...x, agg: e.target.value as PivotAgg } : x)) })} className={`${sel} !w-28 shrink-0`}>
              {(Object.keys(AGG_LABEL) as PivotAgg[]).map((a) => <option key={a} value={a}>{AGG_LABEL[a]}</option>)}
            </select>
            <select value={v.column} onChange={(e) => setCfg({ ...cfg, values: cfg.values.map((x, j) => (j === i ? { ...x, column: e.target.value } : x)) })} className={sel}>
              {v.agg === 'count' && <option value="">(rows)</option>}
              {columnNames.map((c) => <option key={c}>{c}</option>)}
            </select>
            <button onClick={() => setCfg({ ...cfg, values: cfg.values.filter((_, j) => j !== i) })} className="rounded p-1 text-slate-400 hover:bg-slate-100"><Trash2 size={13} /></button>
          </div>
        ))}
        <Button size="sm" variant="ghost" onClick={() => setCfg({ ...cfg, values: [...cfg.values, { column: columnNames.includes('Resolution Hours') ? 'Resolution Hours' : columnNames[0], agg: 'average' }] })}><Plus size={12} /> Add value</Button>

        <div className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Show values as</div>
        <select value={cfg.showAs} onChange={(e) => setCfg({ ...cfg, showAs: e.target.value as PivotConfig['showAs'] })} className={sel}>
          <option value="value">No calculation</option>
          <option value="pctTotal">% of grand total</option>
          <option value="pctRow">% of row total</option>
        </select>
        <div className="mt-4 flex gap-2">
          <Button size="sm" variant="primary" onClick={() => void savePivot()}><Save size={12} /> Save pivot</Button>
          <Button size="sm" onClick={exportPivot} disabled={!result}>Export</Button>
        </div>
        <Note>Uses {scopeLabel}. Click any value to list its incidents.</Note>
      </Card>

      <div className="xl:col-span-3">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-xs text-slate-500">{result ? `${result.rowKeys.length.toLocaleString()} row groups · ${indexes.length.toLocaleString()} source rows` : 'Choose at least one row field and one value'}</div>
          <Tabs value={view} onChange={setView} tabs={[{ value: 'table', label: 'Table' }, { value: 'chart', label: 'Chart' }]} />
        </div>
        {result && view === 'table' && (
          <Card className="scroll-thin max-h-[640px] overflow-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-100">
                {result.colKeys.length > 0 && (
                  <tr>
                    <th colSpan={cfg.rows.length} className="border-b border-r border-slate-200 px-2 py-1 text-left font-semibold text-slate-500">{cfg.column}</th>
                    {colHeads.map((h) => <th key={h} colSpan={nv} className="border-b border-r border-slate-200 px-2 py-1 text-center font-semibold text-navy-900">{h}</th>)}
                  </tr>
                )}
                <tr>
                  {cfg.rows.map((r) => <th key={r} className="border-b border-r border-slate-200 px-2 py-1.5 text-left font-semibold text-navy-900">{r}</th>)}
                  {colHeads.map((h) => cfg.values.map((_, vi) => <th key={`${h}-${vi}`} className="whitespace-nowrap border-b border-r border-slate-200 px-2 py-1.5 text-right font-medium text-slate-600">{valueLabel(vi)}</th>))}
                </tr>
              </thead>
              <tbody>
                {result.rowKeys.map((rk, ri) => (
                  <tr key={ri} className="hover:bg-accent-50">
                    {rk.map((k, j) => <td key={j} className="whitespace-nowrap border-b border-r border-slate-100 px-2 py-1 font-medium text-slate-800">{k}</td>)}
                    {colHeads.map((h, ci) =>
                      cfg.values.map((_, vi) => {
                        const c = colOffset(ci);
                        const isTotal = c === result.colKeys.length;
                        return (
                          <td
                            key={`${h}-${vi}`}
                            onClick={() => openList(`${rk.join(' / ')}${result.colKeys.length && !isTotal ? ` · ${h}` : ''}`, result.cellIndexes[ri][c].map((i) => table.rows[i]))}
                            className={`cursor-pointer border-b border-r border-slate-100 px-2 py-1 text-right tabular-nums ${isTotal && result.colKeys.length ? 'bg-slate-50 font-semibold' : ''}`}
                          >
                            {display(result.cells[ri][c][vi], vi, result.cells[ri][result.colKeys.length][vi])}
                          </td>
                        );
                      }),
                    )}
                  </tr>
                ))}
                <tr className="sticky bottom-0 bg-navy-900 font-semibold text-white">
                  <td colSpan={cfg.rows.length} className="px-2 py-1.5">Grand Total</td>
                  {colHeads.map((h, ci) => cfg.values.map((_, vi) => <td key={`${h}-${vi}`} className="px-2 py-1.5 text-right tabular-nums">{display(result.totals[colOffset(ci)][vi], vi, grand[vi])}</td>))}
                </tr>
              </tbody>
            </table>
          </Card>
        )}
        {result && view === 'chart' && (
          <ChartCard title={`${valueLabel(0)} by ${cfg.rows.join(' / ')}`} subtitle={result.rowKeys.length > 40 ? 'First 40 row groups' : undefined} height={420}>
            <VBar data={chartData.data} series={chartData.series.map((s, i) => ({ key: s, color: chartData.series.length > 1 ? colorFor(s, i) : undefined }))} stacked={chartData.series.length > 1} />
          </ChartCard>
        )}
      </div>
    </div>
  );
}
