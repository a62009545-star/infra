import { useEffect, useMemo, useRef, useState } from 'react';
import { isErr, parseFormula, type Scalar } from '../../lib/formula';
import type { CalcColumn, CellFormat } from '../../lib/types';
import { checkFormula, evaluateRows, formatCell, FORMAT_OPTIONS, type WbTable } from '../../lib/workbench';
import { Button, Modal, Note, Select } from '../../components/ui';
import { FormulaInput, FunctionReference, type FormulaInputHandle } from './FormulaInput';

const EXAMPLES = [
  { label: 'Delay flag', formula: '=IF(ISBLANK([@Resolution Hours]),"No data",IF([@Resolution Hours]>4,"Delayed","Within SLA"))' },
  { label: 'Repeat count on node', formula: '=COUNTIF([Node Name],[@Node Name])' },
  { label: 'Outage hours from timestamps', formula: '=HOURSBETWEEN([@Actual Incident Time],[@Up Time])' },
  { label: 'Incident month', formula: '=TEXT([@Actual Incident Time],"yyyy-mm")' },
  { label: 'Circle + site key', formula: '=UPPER([@Circle])&" / "&[@Site]' },
  { label: 'Share of circle volume', formula: '=COUNTIF([Circle],[@Circle])/COUNTA([Circle])' },
];

export function CalcColumnModal({
  initial,
  table,
  columnNames,
  onSave,
  onDelete,
  onClose,
}: {
  initial: CalcColumn | null;
  table: WbTable;
  columnNames: string[];
  onSave: (c: CalcColumn) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [formula, setFormula] = useState(initial?.formula ?? '=');
  const [format, setFormat] = useState<CellFormat>(initial?.format ?? 'general');
  const [preview, setPreview] = useState<{ values: Scalar[]; errors: number; blanks: number } | null>(null);
  const input = useRef<FormulaInputHandle>(null);
  const others = useMemo(() => columnNames.filter((c) => c.toLowerCase() !== (initial?.name ?? '').toLowerCase()), [columnNames, initial]);
  const syntaxError = formula.trim() === '=' || !formula.trim() ? null : checkFormula(formula);
  const nameClash = name.trim() && others.some((c) => c.toLowerCase() === name.trim().toLowerCase());
  const selfRef = useMemo(() => {
    if (!name.trim() || syntaxError) return false;
    return new RegExp(`\\[@?\\[?${name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]`, 'i').test(formula);
  }, [formula, name, syntaxError]);

  useEffect(() => {
    if (syntaxError || formula.trim().length < 2 || selfRef) {
      setPreview(null);
      return;
    }
    const t = setTimeout(() => {
      try {
        const node = parseFormula(formula);
        const values = evaluateRows(node, table);
        let errors = 0;
        let blanks = 0;
        for (const v of values) {
          if (isErr(v)) errors++;
          else if (v === null || v === '') blanks++;
        }
        setPreview({ values, errors, blanks });
      } catch {
        setPreview(null);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [formula, table, syntaxError, selfRef]);

  const sample = preview ? preview.values.slice(0, 8) : [];
  const firstError = preview ? preview.values.find(isErr) : undefined;
  const canSave = name.trim() && !nameClash && !syntaxError && formula.trim().length > 1 && !selfRef;

  return (
    <Modal open onClose={onClose} wide title={initial ? `Edit calculated column – ${initial.name}` : 'Insert calculated column'}>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-xs font-medium text-slate-600 sm:col-span-2">
              Column name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Delay Flag" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-accent-400" />
              {nameClash && <span className="mt-1 block text-[11px] text-red-600">A column with this name already exists.</span>}
            </label>
            <div className="text-xs font-medium text-slate-600">
              Number format
              <div className="mt-1"><Select value={format} onChange={(v) => setFormat(v as CellFormat)} options={FORMAT_OPTIONS} /></div>
            </div>
          </div>
          <div className="mb-1 text-xs font-medium text-slate-600">Formula</div>
          <FormulaInput ref={input} value={formula} onChange={setFormula} columns={others} rows={4} invalid={!!syntaxError || selfRef} placeholder='=IF([@Resolution Hours]>4,"Delayed","OK")' />
          {syntaxError && <div className="mt-1 text-xs text-red-600">{syntaxError}</div>}
          {selfRef && <div className="mt-1 text-xs text-red-600">A column cannot reference itself.</div>}
          <Note>
            Type <code className="rounded bg-slate-100 px-1">[</code> to pick a column. <code className="rounded bg-slate-100 px-1">[@Column]</code> is this row's value; <code className="rounded bg-slate-100 px-1">[Column]</code> inside SUM, COUNTIF, AVERAGEIF… means the whole column (like an Excel table). Dates are Excel serial numbers, so <code className="rounded bg-slate-100 px-1">([@Up Time]-[@Actual Incident Time])*24</code> gives hours.
          </Note>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {EXAMPLES.map((e) => (
              <button key={e.label} onClick={() => setFormula(e.formula)} className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:border-accent-400 hover:text-navy-800">
                {e.label}
              </button>
            ))}
          </div>

          <div className="mt-4 rounded-lg border border-slate-100 bg-slate-50 p-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-navy-900">Preview</span>
              {preview && (
                <span className="text-slate-500">
                  {table.rowCount.toLocaleString()} rows · <span className={preview.errors ? 'text-red-600' : ''}>{preview.errors.toLocaleString()} errors</span> · {preview.blanks.toLocaleString()} blank
                  {firstError && isErr(firstError) && <> · first error {firstError.code}</>}
                </span>
              )}
            </div>
            {preview ? (
              <table className="w-full text-xs">
                <tbody>
                  {sample.map((v, i) => (
                    <tr key={i} className="border-b border-slate-100 last:border-0">
                      <td className="w-10 py-1 text-slate-400">{i + 1}</td>
                      <td className="py-1 text-slate-500">{String(table.rows[i]?.v.incidentNumber ?? '')}</td>
                      <td className={`py-1 text-right font-mono ${isErr(v) ? 'text-red-600' : 'text-slate-800'}`}>{formatCell(v, format) || <span className="text-slate-300">(blank)</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="text-xs text-slate-400">Enter a valid formula to see results.</div>
            )}
          </div>
          <div className="mt-4 flex justify-between">
            <div>{onDelete && <Button variant="danger" onClick={onDelete}>Delete column</Button>}</div>
            <div className="flex gap-2">
              <Button onClick={onClose}>Cancel</Button>
              <Button variant="primary" disabled={!canSave} onClick={() => onSave({ id: initial?.id ?? `c${Date.now()}`, name: name.trim(), formula: formula.trim().startsWith('=') ? formula.trim() : `=${formula.trim()}`, format })}>
                {initial ? 'Update column' : 'Insert column'}
              </Button>
            </div>
          </div>
        </div>
        <div className="h-[520px] rounded-lg border border-slate-100 p-3">
          <FunctionReference columns={others} onInsert={(t) => input.current?.insert(t)} />
        </div>
      </div>
    </Modal>
  );
}
