import { BarChart3, Table2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from './ui';

// Validated categorical order (fixed, never cycled); single-series marks use the brand blue.
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export const OTHER_COLOR = '#9aa3b2';
export const PRIMARY = '#2370cd';
export const NAVY = '#12336f';

export function colorFor(name: string, idx: number) {
  return name === 'Others' ? OTHER_COLOR : SERIES[idx % SERIES.length];
}

const fmtNum = (v: unknown) => (typeof v === 'number' ? (Number.isInteger(v) ? v.toLocaleString() : v.toFixed(2)) : String(v ?? ''));

function TooltipBox({ active, payload, label, formatter }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; formatter?: (v: number, name: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="mb-1 font-semibold text-navy-900">{label}</div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />
          <span className="text-slate-600">{p.name}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums text-slate-900">{formatter ? formatter(p.value, p.name) : fmtNum(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

export function ChartCard({
  title,
  subtitle,
  children,
  table,
  actions,
  className,
  height = 280,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  table?: { headers: string[]; rows: (string | number)[][] };
  actions?: ReactNode;
  className?: string;
  height?: number;
}) {
  const [showTable, setShowTable] = useState(false);
  return (
    <Card className={className}>
      <div className="flex items-start justify-between gap-2 px-4 pt-3.5">
        <div>
          <h3 className="text-sm font-semibold text-navy-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-1">
          {actions}
          {table && (
            <button
              onClick={() => setShowTable((s) => !s)}
              title={showTable ? 'Show chart' : 'Show table'}
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-navy-800"
            >
              {showTable ? <BarChart3 size={15} /> : <Table2 size={15} />}
            </button>
          )}
        </div>
      </div>
      <div className="px-2 pb-3 pt-2">
        {showTable && table ? (
          <div className="scroll-thin overflow-auto px-2" style={{ maxHeight: height }}>
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  {table.headers.map((h) => (
                    <th key={h} className="px-2 py-1.5 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((r, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    {r.map((c, j) => (
                      <td key={j} className={`px-2 py-1 ${typeof c === 'number' ? 'text-right tabular-nums' : ''}`}>
                        {fmtNum(c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ height }}>{children}</div>
        )}
      </div>
    </Card>
  );
}

function truncate(s: string, n = 22) {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/** Horizontal ranked bars (top-N style). */
export function HBar({
  data,
  valueKey = 'count',
  name = 'Incidents',
  color = PRIMARY,
  onSelect,
  formatter,
  labelWidth = 140,
}: {
  data: object[];
  valueKey?: string;
  name?: string;
  color?: string;
  onSelect?: (name: string) => void;
  formatter?: (v: number) => string;
  labelWidth?: number;
}) {
  if (!data.length) return <NoData />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 36, bottom: 4, left: 4 }} barCategoryGap={4}>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" tickLine={false} axisLine={false} tickFormatter={(v) => (formatter ? formatter(v) : fmtNum(v))} />
        <YAxis type="category" dataKey="name" width={labelWidth} tickLine={false} axisLine={false} interval={0} tickFormatter={(v) => truncate(String(v), Math.floor(labelWidth / 6.3))} />
        <Tooltip cursor={{ fill: '#f1f5fb' }} content={<TooltipBox formatter={formatter ? (v) => formatter(v) : undefined} />} />
        <Bar
          isAnimationActive={false}
          dataKey={valueKey}
          name={name}
          fill={color}
          radius={[0, 4, 4, 0]}
          maxBarSize={18}
          cursor={onSelect ? 'pointer' : undefined}
          onClick={onSelect ? (d: unknown) => onSelect(String((d as { name?: string }).name ?? (d as { payload?: { name: string } }).payload?.name)) : undefined}
          label={{ position: 'right', fontSize: 10, fill: '#5b6475', formatter: (v: unknown) => (formatter ? formatter(Number(v)) : fmtNum(v)) }}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

export interface SeriesDef {
  key: string;
  label?: string;
  color?: string;
}

/** Vertical bars – grouped or stacked. */
export function VBar({
  data,
  xKey = 'label',
  series,
  stacked,
  formatter,
  onSelect,
}: {
  data: object[];
  xKey?: string;
  series: SeriesDef[];
  stacked?: boolean;
  formatter?: (v: number) => string;
  onSelect?: (x: string) => void;
}) {
  if (!data.length) return <NoData />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={data}
        margin={{ top: 8, right: 8, bottom: 4, left: 0 }}
        barGap={2}
        onClick={onSelect ? (s: unknown) => { const l = (s as { activeLabel?: string })?.activeLabel; if (l !== undefined) onSelect(String(l)); } : undefined}
      >
        <CartesianGrid vertical={false} />
        <XAxis dataKey={xKey} tickLine={false} axisLine={{ stroke: '#d5dbe5' }} tickFormatter={(v) => truncate(String(v), 14)} minTickGap={4} />
        <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={(v) => (formatter ? formatter(v) : fmtNum(v))} />
        <Tooltip cursor={{ fill: '#f1f5fb' }} content={<TooltipBox formatter={formatter ? (v) => formatter(v) : undefined} />} />
        {series.length > 1 && <Legend iconType="square" iconSize={9} wrapperStyle={{ fontSize: 11 }} />}
        {series.map((s, i) => (
          <Bar
            isAnimationActive={false}
            key={s.key}
            dataKey={s.key}
            name={s.label ?? s.key}
            fill={s.color ?? (series.length === 1 ? PRIMARY : colorFor(s.key, i))}
            stackId={stacked ? 'a' : undefined}
            radius={stacked ? (i === series.length - 1 ? [4, 4, 0, 0] : 0) : [4, 4, 0, 0]}
            maxBarSize={42}
            stroke={stacked ? '#fff' : undefined}
            strokeWidth={stacked ? 1 : 0}
            cursor={onSelect ? 'pointer' : undefined}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function LineTrend({
  data,
  xKey = 'label',
  series,
  formatter,
}: {
  data: object[];
  xKey?: string;
  series: SeriesDef[];
  formatter?: (v: number) => string;
}) {
  if (!data.length) return <NoData />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey={xKey} tickLine={false} axisLine={{ stroke: '#d5dbe5' }} minTickGap={8} />
        <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={(v) => (formatter ? formatter(v) : fmtNum(v))} />
        <Tooltip content={<TooltipBox formatter={formatter ? (v) => formatter(v) : undefined} />} cursor={{ stroke: '#94a3b8', strokeDasharray: '3 3' }} />
        {series.length > 1 && <Legend iconType="plainline" wrapperStyle={{ fontSize: 11 }} />}
        {series.map((s, i) => (
          <Line
            isAnimationActive={false}
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.label ?? s.key}
            stroke={s.color ?? (series.length === 1 ? PRIMARY : colorFor(s.key, i))}
            strokeWidth={2}
            dot={data.length < 40 ? { r: 3, strokeWidth: 2, fill: '#fff' } : false}
            activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }}
            connectNulls={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Two-part share bar (e.g. SA vs NSA) – more legible than a pie. */
export function ShareBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((a, b) => a + b.value, 0);
  if (!total) return <NoData />;
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full">
        {parts.map((p) => (p.value ? <div key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} title={`${p.label}: ${p.value}`} /> : null))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {parts.map((p) => (
          <span key={p.label} className="flex items-center gap-1.5 text-slate-600">
            <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />
            {p.label}
            <span className="font-medium tabular-nums text-slate-900">
              {p.value.toLocaleString()} ({((p.value / total) * 100).toFixed(1)}%)
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function NoData() {
  return <div className="flex h-full items-center justify-center text-xs text-slate-400">No data for the current filters</div>;
}
