import clsx from 'clsx';
import { ArrowDownAZ, ArrowUpAZ, EyeOff, Filter, FunctionSquare, Pencil, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import { isErr, type Scalar } from '../../lib/formula';
import { COND_LABELS, formatCell, toNumberLoose, type ColumnFilter, type CondOp, type WbColumn, type WbTable } from '../../lib/workbench';
import { useDrill } from '../../components/Drill';
import { Button } from '../../components/ui';

const ROW_H = 26;
const NUM_W = 64;
const HEAD_H = 46;

interface Pos { r: number; c: number }
export interface SortState { col: string; dir: 'asc' | 'desc' }

export function SheetGrid({
  table,
  columns,
  order,
  filters,
  onFilter,
  sort,
  onSort,
  onHide,
  onEditCalc,
  onDeleteCalc,
}: {
  table: WbTable;
  columns: WbColumn[];
  order: number[];
  filters: Record<string, ColumnFilter>;
  onFilter: (col: string, f: ColumnFilter | null) => void;
  sort: SortState | null;
  onSort: (s: SortState | null) => void;
  onHide: (col: string) => void;
  onEditCalc: (col: WbColumn) => void;
  onDeleteCalc: (col: WbColumn) => void;
}) {
  const { openIncident } = useDrill();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 600 });
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [anchor, setAnchor] = useState<Pos | null>(null);
  const [focus, setFocus] = useState<Pos | null>(null);
  const dragging = useRef(false);
  const [menu, setMenu] = useState<{ col: WbColumn; x: number; y: number } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const width = useCallback((c: WbColumn) => widths[c.name] ?? (c.kind === 'calc' ? 160 : 150), [widths]);
  const lefts = useMemo(() => {
    const out: number[] = [];
    let x = NUM_W;
    for (const c of columns) {
      out.push(x);
      x += width(c);
    }
    return { out, total: x };
  }, [columns, width]);
  const arrays = useMemo(() => columns.map((c) => table.column(c.name) ?? []), [columns, table]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setView({ top: el.scrollTop, height: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const up = () => (dragging.current = false);
    window.addEventListener('mouseup', up);
    return () => window.removeEventListener('mouseup', up);
  }, []);
  // reset selection when the shape changes
  useEffect(() => {
    setAnchor(null);
    setFocus(null);
  }, [order.length, columns.length]);

  const first = Math.max(0, Math.floor(view.top / ROW_H) - 6);
  const last = Math.min(order.length, Math.ceil((view.top + view.height) / ROW_H) + 6);

  const sel = anchor && focus ? { r1: Math.min(anchor.r, focus.r), r2: Math.max(anchor.r, focus.r), c1: Math.min(anchor.c, focus.c), c2: Math.max(anchor.c, focus.c) } : null;
  const inSel = (r: number, c: number) => !!sel && r >= sel.r1 && r <= sel.r2 && c >= sel.c1 && c <= sel.c2;

  const stats = useMemo(() => {
    if (!sel) return null;
    let count = 0, nums = 0, sum = 0, min = Infinity, max = -Infinity;
    const cells = (sel.r2 - sel.r1 + 1) * (sel.c2 - sel.c1 + 1);
    if (cells > 3_000_000) return { cells, count: null as number | null, nums, sum, min, max };
    for (let c = sel.c1; c <= sel.c2; c++) {
      const arr = arrays[c];
      for (let r = sel.r1; r <= sel.r2; r++) {
        const v = arr[order[r]];
        if (v === null || v === '') continue;
        count++;
        const n = toNumberLoose(v);
        if (n !== null) {
          nums++;
          sum += n;
          if (n < min) min = n;
          if (n > max) max = n;
        }
      }
    }
    return { cells, count, nums, sum, min, max };
  }, [sel?.r1, sel?.r2, sel?.c1, sel?.c2, arrays, order]); // eslint-disable-line react-hooks/exhaustive-deps

  const scrollIntoView = (p: Pos) => {
    const el = scrollRef.current;
    if (!el) return;
    const y = p.r * ROW_H;
    if (y < el.scrollTop) el.scrollTop = y;
    else if (y + ROW_H + HEAD_H > el.scrollTop + el.clientHeight) el.scrollTop = y + ROW_H + HEAD_H - el.clientHeight;
    const x = lefts.out[p.c];
    const w = width(columns[p.c]);
    if (x - NUM_W < el.scrollLeft) el.scrollLeft = x - NUM_W;
    else if (x + w > el.scrollLeft + el.clientWidth) el.scrollLeft = x + w - el.clientWidth;
  };

  const copySelection = async () => {
    if (!sel) return;
    const cells = (sel.r2 - sel.r1 + 1) * (sel.c2 - sel.c1 + 1);
    if (cells > 500_000) {
      setCopied('Selection too large to copy (max 500,000 cells) – use Export instead');
      return;
    }
    const lines: string[] = [];
    if (sel.r1 === 0 && sel.r2 === order.length - 1) lines.push(columns.slice(sel.c1, sel.c2 + 1).map((c) => c.name).join('\t'));
    for (let r = sel.r1; r <= sel.r2; r++) {
      const row: string[] = [];
      for (let c = sel.c1; c <= sel.c2; c++) row.push(formatCell(arrays[c][order[r]], columns[c].format).replace(/[\t\n\r]+/g, ' '));
      lines.push(row.join('\t'));
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(`Copied ${cells.toLocaleString()} cell(s) – paste into Excel`);
    } catch {
      setCopied('Clipboard not available in this browser context');
    }
    setTimeout(() => setCopied(null), 2500);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!focus) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      void copySelection();
      return;
    }
    if (mod && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      setAnchor({ r: 0, c: 0 });
      setFocus({ r: order.length - 1, c: columns.length - 1 });
      return;
    }
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Enter: [1, 0], Tab: [0, 1] };
    const page = Math.max(1, Math.floor(view.height / ROW_H) - 2);
    let d = moves[e.key];
    if (e.key === 'PageDown') d = [page, 0];
    if (e.key === 'PageUp') d = [-page, 0];
    if (!d) return;
    e.preventDefault();
    if (mod) d = [d[0] ? d[0] * order.length : 0, d[1] ? d[1] * columns.length : 0];
    const next = { r: Math.min(order.length - 1, Math.max(0, focus.r + d[0])), c: Math.min(columns.length - 1, Math.max(0, focus.c + d[1])) };
    if (e.shiftKey && e.key !== 'Enter' && e.key !== 'Tab') setFocus(next);
    else {
      setAnchor(next);
      setFocus(next);
    }
    scrollIntoView(next);
  };

  const startResize = (e: React.MouseEvent, col: WbColumn) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const w0 = width(col);
    const move = (ev: MouseEvent) => setWidths((w) => ({ ...w, [col.name]: Math.max(60, w0 + ev.clientX - x0) }));
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  const activeCol = focus ? columns[focus.c] : null;
  const activeVal = focus && activeCol ? arrays[focus.c][order[focus.r]] : null;
  const addr = focus ? `${XLSX.utils.encode_col(focus.c)}${focus.r + 2}` : '';
  const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(Number(n.toFixed(4))));

  return (
    <div className="flex h-full flex-col">
      {/* formula bar */}
      <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-2 py-1.5">
        <div className="w-24 shrink-0 rounded border border-slate-200 px-2 py-1 text-center font-mono text-xs text-slate-700">{addr || '—'}</div>
        <FunctionSquare size={16} className="shrink-0 text-slate-400" />
        <div className="min-w-0 flex-1 truncate rounded border border-slate-200 px-2 py-1 font-mono text-xs text-slate-800" title={activeCol?.calc?.formula}>
          {activeCol?.kind === 'calc' ? (
            <span>
              <span className="text-accent-500">{activeCol.calc!.formula}</span>
              <span className="ml-3 text-slate-400">→ {formatCell(activeVal, activeCol.format)}</span>
            </span>
          ) : focus ? (
            formatCell(activeVal, activeCol!.format) || <span className="text-slate-300">(blank)</span>
          ) : (
            <span className="text-slate-400">Select a cell</span>
          )}
        </div>
        {activeCol?.kind === 'calc' && (
          <Button size="sm" onClick={() => onEditCalc(activeCol)}>
            <Pencil size={12} /> Edit formula
          </Button>
        )}
      </div>

      <div
        ref={scrollRef}
        tabIndex={0}
        onKeyDown={onKey}
        onScroll={(e) => setView({ top: (e.target as HTMLDivElement).scrollTop, height: (e.target as HTMLDivElement).clientHeight })}
        className="scroll-thin relative min-h-0 flex-1 select-none overflow-auto bg-white text-[12.5px] outline-none"
      >
        <div style={{ width: lefts.total, minWidth: '100%' }}>
          {/* header */}
          <div className="sticky top-0 z-20 flex border-b border-slate-300 bg-slate-100" style={{ height: HEAD_H }}>
            <div
              className="sticky left-0 z-30 flex shrink-0 items-end justify-center border-r border-slate-300 bg-slate-100 pb-1 text-[10px] text-slate-400"
              style={{ width: NUM_W }}
              onClick={() => {
                if (!order.length) return;
                setAnchor({ r: 0, c: 0 });
                setFocus({ r: order.length - 1, c: columns.length - 1 });
              }}
              title="Select all"
            >
              ◢
            </div>
            {columns.map((c, ci) => {
              const f = filters[c.name];
              const sorted = sort?.col === c.name ? sort.dir : null;
              return (
                <div key={c.name} className={clsx('relative flex shrink-0 flex-col border-r border-slate-300', sel && ci >= sel.c1 && ci <= sel.c2 ? 'bg-accent-100' : '')} style={{ width: width(c) }}>
                  <button
                    className="h-[17px] w-full text-center font-mono text-[10px] text-slate-400 hover:bg-slate-200"
                    onClick={(e) => {
                      if (!order.length) return;
                      if (e.shiftKey && anchor) setFocus({ r: order.length - 1, c: ci });
                      else {
                        setAnchor({ r: 0, c: ci });
                        setFocus({ r: order.length - 1, c: ci });
                      }
                      scrollRef.current?.focus();
                    }}
                  >
                    {XLSX.utils.encode_col(ci)}
                  </button>
                  <div className="flex min-w-0 flex-1 items-center gap-1 px-1.5">
                    {c.kind === 'calc' && <span className="rounded bg-navy-900 px-1 text-[9px] font-bold text-white">fx</span>}
                    {c.kind === 'field' && <span className="text-[10px] text-accent-500" title="Mapped field">◆</span>}
                    {c.kind === 'derived' && <span className="text-[10px] text-emerald-600" title="Standardized / derived value">●</span>}
                    <span className="min-w-0 flex-1 truncate font-semibold text-slate-700" title={c.calc ? `${c.name}\n${c.calc.formula}` : c.name}>{c.name}</span>
                    {sorted && (sorted === 'asc' ? <ArrowDownAZ size={12} className="text-navy-700" /> : <ArrowUpAZ size={12} className="text-navy-700" />)}
                    <button
                      className={clsx('rounded p-0.5', f ? 'bg-navy-900 text-white' : 'text-slate-400 hover:bg-slate-200')}
                      onClick={(e) => {
                        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                        setMenu({ col: c, x: Math.min(r.left, window.innerWidth - 320), y: r.bottom + 4 });
                      }}
                      title="Sort & filter"
                    >
                      <Filter size={11} />
                    </button>
                  </div>
                  <div className="absolute right-0 top-0 z-10 h-full w-1.5 cursor-col-resize hover:bg-accent-400" onMouseDown={(e) => startResize(e, c)} />
                </div>
              );
            })}
          </div>
          {/* body */}
          <div className="relative" style={{ height: order.length * ROW_H }}>
            {order.slice(first, last).map((ri, k) => {
              const r = first + k;
              return (
                <div key={r} className="absolute left-0 flex" style={{ top: r * ROW_H, height: ROW_H, width: lefts.total }}>
                  <div
                    className={clsx('sticky left-0 z-10 flex shrink-0 cursor-pointer items-center justify-end border-b border-r border-slate-200 bg-slate-50 pr-2 font-mono text-[10.5px] text-slate-400 hover:text-navy-800', sel && r >= sel.r1 && r <= sel.r2 && 'bg-accent-100 text-navy-800')}
                    style={{ width: NUM_W }}
                    title="Click: select row · Double-click: open incident"
                    onMouseDown={(e) => {
                      if (e.shiftKey && anchor) setFocus({ r, c: columns.length - 1 });
                      else {
                        setAnchor({ r, c: 0 });
                        setFocus({ r, c: columns.length - 1 });
                      }
                    }}
                    onDoubleClick={() => openIncident(table.rows[ri])}
                  >
                    {r + 2}
                  </div>
                  {columns.map((c, ci) => {
                    const v: Scalar = arrays[ci][ri];
                    const shown = formatCell(v, c.format);
                    const num = typeof v === 'number' || (v !== null && toNumberLoose(v) !== null);
                    const isFocus = focus?.r === r && focus?.c === ci;
                    return (
                      <div
                        key={c.name}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          if (e.shiftKey && anchor) setFocus({ r, c: ci });
                          else {
                            setAnchor({ r, c: ci });
                            setFocus({ r, c: ci });
                          }
                          dragging.current = true;
                        }}
                        onMouseEnter={() => dragging.current && setFocus({ r, c: ci })}
                        className={clsx(
                          'shrink-0 truncate border-b border-r border-slate-100 px-1.5 leading-[25px]',
                          num && 'text-right tabular-nums',
                          isErr(v) && 'text-red-600',
                          c.kind === 'calc' && !inSel(r, ci) && 'bg-blue-50/40',
                          inSel(r, ci) && 'bg-accent-100',
                          isFocus && 'outline outline-2 -outline-offset-2 outline-navy-700',
                        )}
                        style={{ width: width(c) }}
                        title={shown.length > 18 ? shown : undefined}
                      >
                        {shown}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
          {order.length === 0 && <div className="p-8 text-center text-sm text-slate-400">No rows match the current filters.</div>}
        </div>
      </div>

      {/* status bar */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
        <span>{order.length.toLocaleString()} of {table.rowCount.toLocaleString()} rows</span>
        {copied && <span className="text-emerald-700">{copied}</span>}
        <span className="ml-auto" />
        {stats && stats.count !== null && (
          <>
            <span>Count: <b>{stats.count.toLocaleString()}</b></span>
            {stats.nums > 0 && (
              <>
                <span>Numerical count: <b>{stats.nums.toLocaleString()}</b></span>
                <span>Sum: <b>{fmt(stats.sum)}</b></span>
                <span>Average: <b>{fmt(stats.sum / stats.nums)}</b></span>
                <span>Min: <b>{fmt(stats.min)}</b></span>
                <span>Max: <b>{fmt(stats.max)}</b></span>
              </>
            )}
          </>
        )}
        {stats && stats.count === null && <span>{stats.cells.toLocaleString()} cells selected</span>}
        {sel && <button className="text-accent-500 hover:underline" onClick={() => void copySelection()}>Copy (Ctrl+C)</button>}
      </div>

      {menu &&
        createPortal(
          <HeaderMenu
            col={menu.col}
            x={menu.x}
            y={menu.y}
            values={table.column(menu.col.name) ?? []}
            filter={filters[menu.col.name]}
            onClose={() => setMenu(null)}
            onSort={(dir) => {
              onSort({ col: menu.col.name, dir });
              setMenu(null);
            }}
            onClearSort={sort?.col === menu.col.name ? () => { onSort(null); setMenu(null); } : undefined}
            onApply={(f) => {
              onFilter(menu.col.name, f);
              setMenu(null);
            }}
            onHide={() => {
              onHide(menu.col.name);
              setMenu(null);
            }}
            onEdit={menu.col.kind === 'calc' ? () => { onEditCalc(menu.col); setMenu(null); } : undefined}
            onDelete={menu.col.kind === 'calc' ? () => { onDeleteCalc(menu.col); setMenu(null); } : undefined}
          />,
          document.body,
        )}
    </div>
  );
}

function HeaderMenu({
  col, x, y, values, filter, onClose, onSort, onClearSort, onApply, onHide, onEdit, onDelete,
}: {
  col: WbColumn; x: number; y: number; values: Scalar[]; filter?: ColumnFilter;
  onClose: () => void; onSort: (d: 'asc' | 'desc') => void; onClearSort?: () => void; onApply: (f: ColumnFilter | null) => void; onHide: () => void; onEdit?: () => void; onDelete?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onClose();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    setTimeout(() => document.addEventListener('mousedown', h));
    window.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      window.removeEventListener('keydown', k);
    };
  }, [onClose]);
  const distinct = useMemo(() => {
    const m = new Map<string, number>();
    for (const v of values) {
      const s = formatCell(v, col.format);
      m.set(s, (m.get(s) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : a[0].localeCompare(b[0], undefined, { numeric: true })));
  }, [values, col.format]);
  const [q, setQ] = useState('');
  const [checked, setChecked] = useState<Set<string>>(() => new Set(filter?.values ?? distinct.map((d) => d[0])));
  const [op, setOp] = useState<CondOp | ''>(filter?.cond?.op ?? '');
  const [a, setA] = useState(filter?.cond?.a ?? '');
  const [b, setB] = useState(filter?.cond?.b ?? '');
  const shown = distinct.filter(([s]) => !q || s.toLowerCase().includes(q.toLowerCase())).slice(0, 1000);
  const allChecked = checked.size === distinct.length;

  const apply = () => {
    const f: ColumnFilter = {};
    if (!allChecked) f.values = [...checked];
    if (op) f.cond = { op, a, b };
    onApply(f.values || f.cond ? f : null);
  };

  return (
    <div ref={ref} className="fixed z-[60] w-[310px] rounded-lg border border-slate-200 bg-white text-sm shadow-2xl" style={{ left: Math.max(8, x), top: Math.min(y, window.innerHeight - 520) }}>
      <div className="border-b border-slate-100 px-3 py-2 text-xs font-semibold text-navy-900">{col.name}</div>
      <div className="border-b border-slate-100 py-1">
        <MenuItem icon={<ArrowDownAZ size={14} />} label="Sort A → Z / smallest to largest" onClick={() => onSort('asc')} />
        <MenuItem icon={<ArrowUpAZ size={14} />} label="Sort Z → A / largest to smallest" onClick={() => onSort('desc')} />
        {onClearSort && <MenuItem icon={<X size={14} />} label="Clear sort" onClick={onClearSort} />}
        {onEdit && <MenuItem icon={<Pencil size={14} />} label="Edit formula…" onClick={onEdit} />}
        {onDelete && <MenuItem icon={<Trash2 size={14} />} label="Delete calculated column" onClick={onDelete} danger />}
        <MenuItem icon={<EyeOff size={14} />} label="Hide column" onClick={onHide} />
      </div>
      <div className="p-3">
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Condition</div>
        <div className="mb-2 flex gap-1.5">
          <select value={op} onChange={(e) => setOp(e.target.value as CondOp | '')} className="min-w-0 flex-1 rounded border border-slate-200 px-1.5 py-1 text-xs">
            <option value="">(none)</option>
            {(Object.keys(COND_LABELS) as CondOp[]).map((k) => (
              <option key={k} value={k}>{COND_LABELS[k]}</option>
            ))}
          </select>
          {op && op !== 'blank' && op !== 'nblank' && <input value={a} onChange={(e) => setA(e.target.value)} className="w-20 rounded border border-slate-200 px-1.5 py-1 text-xs" placeholder="value" />}
          {op === 'between' && <input value={b} onChange={(e) => setB(e.target.value)} className="w-20 rounded border border-slate-200 px-1.5 py-1 text-xs" placeholder="and" />}
        </div>
        <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <span>Values ({distinct.length.toLocaleString()})</span>
          <span className="flex gap-2 normal-case tracking-normal">
            <button className="text-accent-500 hover:underline" onClick={() => setChecked(new Set(distinct.map((d) => d[0])))}>All</button>
            <button className="text-slate-500 hover:underline" onClick={() => setChecked(new Set())}>None</button>
          </span>
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search values…" className="mb-1.5 w-full rounded border border-slate-200 px-2 py-1 text-xs outline-none focus:border-accent-400" />
        <div className="scroll-thin max-h-52 overflow-auto rounded border border-slate-100">
          {shown.map(([s, n]) => (
            <label key={s} className="flex cursor-pointer items-center gap-2 px-2 py-0.5 text-xs hover:bg-slate-50">
              <input
                type="checkbox"
                checked={checked.has(s)}
                onChange={(e) => {
                  const next = new Set(checked);
                  if (e.target.checked) next.add(s);
                  else next.delete(s);
                  setChecked(next);
                }}
              />
              <span className="min-w-0 flex-1 truncate">{s === '' ? <i className="text-slate-400">(Blanks)</i> : s}</span>
              <span className="text-slate-400">{n.toLocaleString()}</span>
            </label>
          ))}
          {distinct.length > shown.length && !q && <div className="px-2 py-1 text-[11px] text-slate-400">Showing first 1,000 values – search to narrow</div>}
        </div>
        <div className="mt-3 flex justify-end gap-2">
          {filter && <Button size="sm" variant="ghost" onClick={() => onApply(null)}>Clear filter</Button>}
          <Button size="sm" variant="primary" onClick={apply} disabled={checked.size === 0 && !op}>Apply</Button>
        </div>
      </div>
    </div>
  );
}

function MenuItem({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={clsx('flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-slate-50', danger ? 'text-red-600' : 'text-slate-700')}>
      {icon}
      {label}
    </button>
  );
}
