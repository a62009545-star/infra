import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isErr, type Scalar } from '../../lib/formula';
import { exportXlsx, stamp } from '../../lib/export';
import type { CellFormat, SavedFormula } from '../../lib/types';
import { checkFormula, formatCell, FORMAT_OPTIONS, type WbTable } from '../../lib/workbench';
import { Badge, Button, Card, Note } from '../../components/ui';
import { FormulaInput, FunctionReference, type FormulaInputHandle } from './FormulaInput';

export function FormulaSheet({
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
  saved: SavedFormula[];
  onSave: (f: SavedFormula[]) => Promise<void>;
  scopeLabel: string;
}) {
  const [rows, setRows] = useState<SavedFormula[]>(saved);
  const [active, setActive] = useState<string | null>(saved[0]?.id ?? null);
  const [saving, setSaving] = useState(false);
  const refs = useRef<Record<string, FormulaInputHandle | null>>({});
  useEffect(() => setRows(saved), [saved]);
  const dirty = JSON.stringify(rows) !== JSON.stringify(saved);

  const results = useMemo(() => {
    const out: Record<string, { value: Scalar; error?: string }> = {};
    for (const r of rows) {
      const err = checkFormula(r.formula);
      if (err) {
        out[r.id] = { value: null, error: err };
        continue;
      }
      try {
        out[r.id] = { value: table.evaluateAggregate(r.formula, indexes) };
      } catch (e) {
        out[r.id] = { value: null, error: e instanceof Error ? e.message : String(e) };
      }
    }
    return out;
  }, [rows, table, indexes]);

  const update = (id: string, patch: Partial<SavedFormula>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const add = () => {
    const id = `f${Date.now()}`;
    setRows((rs) => [...rs, { id, label: `Formula ${rs.length + 1}`, formula: '=', format: 'general' }]);
    setActive(id);
    setTimeout(() => refs.current[id]?.focus(), 50);
  };
  const save = async () => {
    setSaving(true);
    try {
      await onSave(rows);
    } finally {
      setSaving(false);
    }
  };
  const exportResults = () =>
    exportXlsx(`formula-sheet-${stamp()}`, [
      { title: 'Formulas', headers: ['Label', 'Formula', 'Result'], rows: rows.map((r) => [r.label, r.formula, results[r.id]?.error ? `Error: ${results[r.id].error}` : formatCell(results[r.id]?.value ?? null, r.format)]) },
    ], [['Scope', scopeLabel], ['Generated', new Date().toLocaleString()]]);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-4">
      <Card className="p-4 xl:col-span-3">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="mr-auto">
            <h3 className="text-sm font-semibold text-navy-900">Formula sheet</h3>
            <p className="text-xs text-slate-500">Excel formulas over whole columns – evaluated on {scopeLabel}.</p>
          </div>
          {dirty && <Badge tone="amber">Unsaved changes</Badge>}
          <Button size="sm" onClick={add}><Plus size={13} /> Add formula</Button>
          <Button size="sm" onClick={exportResults}>Export results</Button>
          <Button size="sm" variant="primary" disabled={!dirty || saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save sheet'}</Button>
        </div>
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          <div className="grid grid-cols-12 gap-3 bg-slate-50 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <div className="col-span-3">Label</div>
            <div className="col-span-5">Formula</div>
            <div className="col-span-2">Format</div>
            <div className="col-span-2 text-right">Result</div>
          </div>
          {rows.map((r) => {
            const res = results[r.id];
            const err = res?.error || (res && isErr(res.value) ? res.value.code : null);
            return (
              <div key={r.id} className={`grid grid-cols-12 items-start gap-3 px-3 py-2 ${active === r.id ? 'bg-accent-50/60' : ''}`}>
                <input value={r.label} onChange={(e) => update(r.id, { label: e.target.value })} className="col-span-3 rounded-md border border-transparent px-2 py-1.5 text-sm font-medium text-navy-900 hover:border-slate-200 focus:border-accent-400 focus:outline-none" />
                <div className="col-span-5">
                  <FormulaInput
                    ref={(h) => {
                      refs.current[r.id] = h;
                    }}
                    value={r.formula}
                    onChange={(v) => update(r.id, { formula: v })}
                    columns={columnNames}
                    rows={1}
                    onFocus={() => setActive(r.id)}
                    invalid={!!res?.error}
                  />
                  {res?.error && <div className="mt-0.5 text-[11px] text-red-600">{res.error}</div>}
                </div>
                <select value={r.format} onChange={(e) => update(r.id, { format: e.target.value as CellFormat })} className="col-span-2 rounded-md border border-slate-200 px-1.5 py-1.5 text-xs">
                  {FORMAT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                <div className="col-span-2 flex items-center justify-end gap-2">
                  <span className={`text-right text-lg font-semibold tabular-nums ${err ? 'text-red-600' : 'text-navy-900'}`}>{res?.error ? '—' : formatCell(res?.value ?? null, r.format) || '—'}</span>
                  <button onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))} className="rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-600" title="Delete"><Trash2 size={14} /></button>
                </div>
              </div>
            );
          })}
          {!rows.length && <div className="px-3 py-6 text-center text-xs text-slate-400">No formulas – click “Add formula”.</div>}
        </div>
        <Note>
          Examples: <code>=COUNTIFS([Circle],"Delhi",[Impact (SA/NSA)],"SA")</code> · <code>=AVERAGEIF([Domain],"RAN",[Resolution Hours])</code> · <code>=SUMPRODUCT(([Resolution Hours]&gt;24)*1)/COUNT([Resolution Hours])</code> · <code>=MAXIFS([Resolution Hours],[Vendor],"Nokia")</code>. Criteria support <code>"&gt;10"</code>, <code>"&lt;&gt;Closed"</code> and wildcards <code>"*fiber*"</code>. Results follow the global filters and the Sheet's column filters.
        </Note>
      </Card>
      <Card className="h-[560px] p-3">
        <FunctionReference columns={columnNames} onInsert={(t) => active && refs.current[active]?.insert(t)} />
      </Card>
    </div>
  );
}
