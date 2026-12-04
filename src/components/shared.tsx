import { useMemo, type ReactNode } from 'react';
import { byField, fixed, groupStats, num, pct, type GroupRow } from '../lib/analytics';
import { FIELD_BY_KEY } from '../lib/fields';
import { formatHours } from '../lib/parse';
import type { Incident } from '../lib/types';
import { useData } from '../store/DataContext';
import { ChartCard, HBar } from './charts';
import { useDrill } from './Drill';
import { Card, DataTable, Empty, type Column } from './ui';
import { Link } from 'react-router-dom';

export function groupColumns(opts: { label: string; extra?: Column<GroupRow>[]; compact?: boolean }): Column<GroupRow>[] {
  const base: Column<GroupRow>[] = [
    { key: 'name', header: opts.label, value: (r) => r.name, render: (r) => <span className="font-medium text-navy-900">{r.name}</span> },
    { key: 'count', header: 'Incidents', align: 'right', value: (r) => r.count, render: (r) => num(r.count) },
    { key: 'share', header: 'Share', align: 'right', value: (r) => r.share, render: (r) => pct(r.share) },
  ];
  const full: Column<GroupRow>[] = [
    { key: 'open', header: 'Open', align: 'right', value: (r) => r.open },
    { key: 'closed', header: 'Closed', align: 'right', value: (r) => r.closed },
    { key: 'sa', header: 'SA', align: 'right', value: (r) => r.sa },
    { key: 'nsa', header: 'NSA', align: 'right', value: (r) => r.nsa },
    { key: 'saPct', header: 'SA %', align: 'right', value: (r) => r.saPct, render: (r) => pct(r.saPct) },
    { key: 'svc', header: 'Svc Affecting', align: 'right', value: (r) => r.serviceAffecting },
    { key: 'reopened', header: 'Reopened', align: 'right', value: (r) => r.reopened },
    { key: 'avgRes', header: 'Avg Resolution', align: 'right', value: (r) => r.avgRes, render: (r) => formatHours(r.avgRes) },
    { key: 'avgUp', header: 'Avg Uptime', align: 'right', value: (r) => r.avgUp, render: (r) => formatHours(r.avgUp) },
  ];
  return [...base, ...(opts.compact ? [] : full), ...(opts.extra ?? [])];
}

export function toChartTable(rows: GroupRow[], label: string) {
  return { headers: [label, 'Incidents', 'Share %'], rows: rows.map((r) => [r.name, r.count, Number(r.share.toFixed(2))]) };
}

/** Top-N ranked bar for one canonical field, with drill-down to the incident list. */
export function TopFieldCard({
  field,
  title,
  n = 10,
  incidents,
  height,
  className,
  excludeBlank,
  metric = 'count',
}: {
  field: string;
  title?: string;
  n?: number;
  incidents?: Incident[];
  height?: number;
  className?: string;
  excludeBlank?: boolean;
  metric?: 'count' | 'avgRes';
}) {
  const { filtered, settings } = useData();
  const { openList } = useDrill();
  const data = incidents ?? filtered;
  const label = FIELD_BY_KEY[field]?.label ?? field;
  const mapped = (settings.fieldMap[field] ?? []).length > 0;
  const rows = useMemo(() => {
    let r = groupStats(data, byField(field));
    if (excludeBlank) r = r.filter((x) => x.name !== '(Blank)');
    if (metric === 'avgRes') r = r.filter((x) => x.avgRes !== null).sort((a, b) => b.avgRes! - a.avgRes!);
    return r;
  }, [data, field, excludeBlank, metric]);
  const top = rows.slice(0, n).map((r) => ({ ...r, value: metric === 'avgRes' ? Number(r.avgRes!.toFixed(2)) : r.count }));
  return (
    <ChartCard
      className={className}
      title={title ?? `Top ${n} ${label}`}
      subtitle={!mapped ? <span className="text-amber-700">Field “{label}” is not mapped – configure in Settings & Mapping</span> : `${rows.length.toLocaleString()} distinct values${metric === 'avgRes' ? ' · average resolution (hrs)' : ''}`}
      height={height ?? Math.max(200, Math.min(n, top.length) * 26 + 30)}
      table={{ headers: [label, metric === 'avgRes' ? 'Avg Resolution (hrs)' : 'Incidents', 'Share %'], rows: rows.map((r) => [r.name, metric === 'avgRes' ? Number(fixed(r.avgRes)) : r.count, Number(r.share.toFixed(2))]) }}
    >
      <HBar
        data={top}
        valueKey="value"
        name={metric === 'avgRes' ? 'Avg resolution (hrs)' : 'Incidents'}
        formatter={metric === 'avgRes' ? (v) => `${v.toFixed(1)}h` : undefined}
        onSelect={(name) => openList(`${label}: ${name}`, data.filter((i) => (i.v[field] || '(Blank)') === name))}
      />
    </ChartCard>
  );
}

export function GroupTableCard({ title, field, incidents, extra, compact }: { title?: string; field: string; incidents?: Incident[]; extra?: Column<GroupRow>[]; compact?: boolean }) {
  const { filtered, settings } = useData();
  const { openList } = useDrill();
  const data = incidents ?? filtered;
  const label = FIELD_BY_KEY[field]?.label ?? field;
  const rows = useMemo(() => groupStats(data, byField(field), settings.resolutionThresholdHrs), [data, field, settings.resolutionThresholdHrs]);
  return (
    <Card className="p-4">
      <h3 className="mb-2 text-sm font-semibold text-navy-900">{title ?? `${label} breakdown`}</h3>
      <DataTable
        rows={rows}
        columns={groupColumns({ label, extra, compact })}
        initialSort={{ key: 'count', dir: 'desc' }}
        onRowClick={(r) => openList(`${label}: ${r.name}`, data.filter((i) => (i.v[field] || '(Blank)') === r.name))}
      />
    </Card>
  );
}

export function RequireData({ children }: { children: ReactNode }) {
  const { incidents, loading } = useData();
  if (!loading && incidents.length === 0)
    return (
      <Empty title="No incident data yet">
        Upload one or more Excel files on the <Link to="/upload" className="text-accent-500 underline">Excel Upload</Link> page to populate the analytics.
      </Empty>
    );
  return <>{children}</>;
}

export function Grid({ children, cols = 2 }: { children: ReactNode; cols?: 1 | 2 | 3 }) {
  const c = cols === 3 ? 'xl:grid-cols-3 lg:grid-cols-2' : cols === 2 ? 'lg:grid-cols-2' : '';
  return <div className={`mb-4 grid grid-cols-1 gap-4 ${c}`}>{children}</div>;
}
