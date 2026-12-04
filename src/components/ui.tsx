import clsx from 'clsx';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx('rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]', className)}>{children}</div>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-navy-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Section({ title, children, subtitle }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="mb-6">
      <div className="mb-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-navy-800">{title}</h2>
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

export function Kpi({
  label,
  value,
  sub,
  icon,
  tone = 'default',
  onClick,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  tone?: 'default' | 'primary';
  onClick?: () => void;
}) {
  return (
    <div
      className={clsx(
        'rounded-xl border p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
        tone === 'primary' ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-200 bg-white',
        onClick && 'cursor-pointer transition hover:border-accent-400',
      )}
    >
      <div onClick={onClick} className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-2">
          <span className={clsx('text-[11px] font-medium uppercase tracking-wider', tone === 'primary' ? 'text-blue-200' : 'text-slate-500')}>{label}</span>
          {icon && <span className={tone === 'primary' ? 'text-blue-200' : 'text-accent-500'}>{icon}</span>}
        </div>
        <div className={clsx('mt-2 text-2xl font-semibold tabular-nums', tone === 'primary' ? 'text-white' : 'text-navy-900')}>{value}</div>
        {sub && <div className={clsx('mt-1 text-xs', tone === 'primary' ? 'text-blue-100' : 'text-slate-500')}>{sub}</div>}
      </div>
    </div>
  );
}

export function KpiGrid({ children }: { children: ReactNode }) {
  return <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{children}</div>;
}

export function Button({
  children,
  onClick,
  variant = 'secondary',
  size = 'md',
  disabled,
  type = 'button',
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  disabled?: boolean;
  type?: 'button' | 'submit';
  title?: string;
}) {
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-sm',
        variant === 'primary' && 'bg-navy-900 text-white hover:bg-navy-800',
        variant === 'secondary' && 'border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50',
        variant === 'ghost' && 'text-slate-600 hover:bg-slate-100',
        variant === 'danger' && 'border border-red-200 bg-white text-red-700 hover:bg-red-50',
      )}
    >
      {children}
    </button>
  );
}

export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'blue' | 'red' | 'amber' | 'green' }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700',
    blue: 'bg-accent-100 text-navy-700',
    red: 'bg-red-50 text-red-700',
    amber: 'bg-amber-50 text-amber-800',
    green: 'bg-emerald-50 text-emerald-700',
  };
  return <span className={clsx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium', tones[tone])}>{children}</span>;
}

export function Select({
  value,
  onChange,
  options,
  className,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
  label?: string;
}) {
  return (
    <label className={clsx('inline-flex items-center gap-2 text-xs text-slate-500', className)}>
      {label && <span className="whitespace-nowrap">{label}</span>}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-accent-400 focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function useClickOutside(ref: React.RefObject<HTMLElement | null>, cb: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) cb();
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [ref, cb]);
}

export function MultiSelect({
  label,
  options,
  value,
  onChange,
  width = 'w-full',
}: {
  label: string;
  options: { value: string; label: string }[] | string[];
  value: string[];
  onChange: (v: string[]) => void;
  width?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));
  const opts = useMemo(() => (options as (string | { value: string; label: string })[]).map((o) => (typeof o === 'string' ? { value: o, label: o } : o)), [options]);
  const shown = useMemo(() => {
    const l = q.toLowerCase();
    return (l ? opts.filter((o) => o.label.toLowerCase().includes(l)) : opts).slice(0, 500);
  }, [opts, q]);
  const sel = new Set(value);
  const toggle = (v: string) => onChange(sel.has(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <div className={clsx('relative', width)} ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={clsx(
          'flex w-full items-center justify-between gap-2 rounded-lg border bg-white px-2.5 py-1.5 text-left text-sm',
          value.length ? 'border-accent-400 text-navy-800' : 'border-slate-200 text-slate-600',
        )}
      >
        <span className="truncate">
          <span className="text-slate-500">{label}</span>
          {value.length > 0 && <span className="ml-1 font-medium">{value.length === 1 ? `: ${opts.find((o) => o.value === value[0])?.label ?? value[0]}` : `(${value.length})`}</span>}
        </span>
        <ChevronDown size={14} className="shrink-0 text-slate-400" />
      </button>
      {open && (
        <div className="absolute z-40 mt-1 w-72 max-w-[90vw] rounded-lg border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center gap-2 border-b border-slate-100 px-2.5 py-2">
            <Search size={14} className="text-slate-400" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${label.toLowerCase()}…`} className="w-full text-sm outline-none" />
          </div>
          <div className="flex justify-between px-2.5 py-1.5 text-xs">
            <button className="text-accent-500 hover:underline" onClick={() => onChange(Array.from(new Set([...value, ...shown.map((s) => s.value)])))}>
              Select shown
            </button>
            <button className="text-slate-500 hover:underline" onClick={() => onChange([])}>
              Clear
            </button>
          </div>
          <div className="scroll-thin max-h-64 overflow-auto pb-1">
            {shown.length === 0 && <div className="px-3 py-2 text-xs text-slate-400">No options</div>}
            {shown.map((o) => (
              <button key={o.value} onClick={() => toggle(o.value)} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-sm hover:bg-slate-50">
                <span className={clsx('flex h-4 w-4 shrink-0 items-center justify-center rounded border', sel.has(o.value) ? 'border-navy-800 bg-navy-800 text-white' : 'border-slate-300')}>
                  {sel.has(o.value) && <Check size={11} />}
                </span>
                <span className="truncate">{o.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string }[] }) {
  return (
    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
      {tabs.map((t) => (
        <button
          key={t.value}
          onClick={() => onChange(t.value)}
          className={clsx('rounded-md px-3 py-1 text-xs font-medium', value === t.value ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-100')}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title = 'No data', children }: { title?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 px-6 py-10 text-center">
      <div className="text-sm font-medium text-slate-600">{title}</div>
      {children && <div className="mt-1 text-xs text-slate-500">{children}</div>}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-slate-500">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-navy-800" />
      {label}
    </div>
  );
}

export interface Column<T> {
  key: string;
  header: string;
  render?: (row: T) => ReactNode;
  value?: (row: T) => string | number | null | undefined;
  align?: 'left' | 'right';
  width?: string;
}

/** Sortable, paginated table for aggregated results. */
export function DataTable<T>({
  rows,
  columns,
  pageSize = 10,
  initialSort,
  onRowClick,
  dense,
}: {
  rows: T[];
  columns: Column<T>[];
  pageSize?: number;
  initialSort?: { key: string; dir: 'asc' | 'desc' };
  onRowClick?: (row: T) => void;
  dense?: boolean;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(0);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.value) return rows;
    const f = col.value;
    return [...rows].sort((a, b) => {
      const x = f(a);
      const y = f(b);
      if (x === y) return 0;
      if (x === null || x === undefined || x === '') return 1;
      if (y === null || y === undefined || y === '') return -1;
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
      return sort.dir === 'asc' ? r : -r;
    });
  }, [rows, sort, columns]);
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const p = Math.min(page, pages - 1);
  const shown = sorted.slice(p * pageSize, p * pageSize + pageSize);
  return (
    <div>
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wider text-slate-500">
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={clsx('whitespace-nowrap px-3 py-2 font-medium', c.align === 'right' && 'text-right', c.value && 'cursor-pointer select-none hover:text-navy-800')}
                  style={{ width: c.width }}
                  onClick={() => c.value && setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: c.key, dir: 'desc' }))}
                >
                  <span className="inline-flex items-center gap-1">
                    {c.header}
                    {c.value && (sort?.key === c.key ? sort.dir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} /> : <ArrowUpDown size={11} className="opacity-30" />)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-3 py-6 text-center text-xs text-slate-400">
                  No records
                </td>
              </tr>
            )}
            {shown.map((r, i) => (
              <tr key={i} onClick={() => onRowClick?.(r)} className={clsx('border-b border-slate-100 last:border-0', onRowClick && 'cursor-pointer hover:bg-accent-50')}>
                {columns.map((c) => (
                  <td key={c.key} className={clsx('px-3 text-slate-700', dense ? 'py-1.5' : 'py-2', c.align === 'right' && 'text-right tabular-nums')}>
                    {c.render ? c.render(r) : String(c.value?.(r) ?? '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sorted.length > pageSize && (
        <div className="flex items-center justify-between border-t border-slate-100 px-3 pt-2 text-xs text-slate-500">
          <span>
            {p * pageSize + 1}–{Math.min(sorted.length, (p + 1) * pageSize)} of {sorted.length.toLocaleString()}
          </span>
          <div className="flex gap-1">
            <Button size="sm" disabled={p === 0} onClick={() => setPage(p - 1)}>
              Prev
            </Button>
            <Button size="sm" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-navy-950/40 p-4 backdrop-blur-[1px]" onMouseDown={onClose}>
      <div className={clsx('mt-10 w-full rounded-xl bg-white shadow-2xl', wide ? 'max-w-6xl' : 'max-w-3xl')} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <div className="font-semibold text-navy-900">{title}</div>
          <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{children}</p>;
}
