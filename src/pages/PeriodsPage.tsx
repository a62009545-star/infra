import { useMemo } from 'react';
import { byField, crossTab, num, pct, periodSeries } from '../lib/analytics';
import { formatHours } from '../lib/parse';
import { useData } from '../store/DataContext';
import { ChartCard, colorFor, SERIES, VBar } from '../components/charts';
import { useDrill } from '../components/Drill';
import { Grid, RequireData } from '../components/shared';
import { Card, DataTable, Kpi, KpiGrid, PageHeader, Section } from '../components/ui';

type Row = ReturnType<typeof periodSeries>[number];

function periodTable(rows: Row[], label: string, growthLabel: string, onOpen: (r: Row) => void) {
  return (
    <DataTable
      rows={[...rows].reverse()}
      pageSize={12}
      onRowClick={onOpen}
      columns={[
        { key: 'label', header: label, value: (r) => r.key, render: (r) => <b className="text-navy-900">{r.label}</b> },
        { key: 'count', header: 'Incidents', align: 'right', value: (r) => r.count, render: (r) => num(r.count) },
        { key: 'g', header: growthLabel, align: 'right', value: (r) => r.growth, render: (r) => (r.growth === null ? 'n/a' : `${r.growth > 0 ? '+' : ''}${r.growth.toFixed(1)}%`) },
        { key: 'sa', header: 'SA', align: 'right', value: (r) => r.sa },
        { key: 'nsa', header: 'NSA', align: 'right', value: (r) => r.nsa },
        { key: 'saPct', header: 'SA %', align: 'right', value: (r) => r.saPct, render: (r) => pct(r.saPct) },
        { key: 'res', header: 'Avg Resolution', align: 'right', value: (r) => r.avgRes, render: (r) => formatHours(r.avgRes) },
        { key: 'up', header: 'Avg Uptime', align: 'right', value: (r) => r.avgUp, render: (r) => formatHours(r.avgUp) },
        { key: 'reo', header: 'Reopened', align: 'right', value: (r) => r.reopened },
      ]}
    />
  );
}

export default function PeriodsPage() {
  const { filtered } = useData();
  const { openList } = useDrill();
  const q = useMemo(() => periodSeries(filtered, 'quarter'), [filtered]);
  const y = useMemo(() => periodSeries(filtered, 'year'), [filtered]);
  const circleY = useMemo(() => crossTab(filtered, 'year', byField('circle')), [filtered]);
  const domainY = useMemo(() => crossTab(filtered, 'year', byField('domain')), [filtered]);
  const lq = q[q.length - 1];
  const ly = y[y.length - 1];
  const hrsData = (rows: Row[]) => rows.map((r) => ({ ...r, avgResH: r.avgRes === null ? null : Number(r.avgRes.toFixed(2)) }));

  const stack = (title: string, x: { data: Record<string, string | number>[]; columns: string[] }) => (
    <ChartCard title={title} height={300} table={{ headers: ['Year', ...x.columns], rows: x.data.map((r) => [r.label as string, ...x.columns.map((c) => r[c] as number)]) }}>
      <VBar data={x.data} series={x.columns.map((c, i) => ({ key: c, color: colorFor(c, i) }))} />
    </ChartCard>
  );

  return (
    <RequireData>
      <PageHeader title="Quarterly & Yearly Analysis" subtitle="Growth is calculated only when the previous period's baseline is non-zero." />
      <KpiGrid>
        <Kpi tone="primary" label="Quarters" value={num(q.length)} sub={q.length ? `${q[0].label} – ${lq.label}` : ''} />
        <Kpi label="Latest quarter" value={lq ? num(lq.count) : '—'} sub={lq?.label} />
        <Kpi label="QoQ growth" value={lq?.growth == null ? 'n/a' : `${lq.growth > 0 ? '+' : ''}${lq.growth.toFixed(1)}%`} />
        <Kpi label="Years" value={num(y.length)} sub={y.map((r) => r.label).join(', ')} />
        <Kpi label="Latest year" value={ly ? num(ly.count) : '—'} sub={ly?.label} />
        <Kpi label="YoY growth" value={ly?.growth == null ? 'n/a' : `${ly.growth > 0 ? '+' : ''}${ly.growth.toFixed(1)}%`} sub="Partial years compare as-is" />
      </KpiGrid>
      <Grid>
        <ChartCard title="Quarter-wise incident count" table={{ headers: ['Quarter', 'Incidents', 'QoQ %'], rows: q.map((r) => [r.label, r.count, r.growth === null ? '—' : Number(r.growth.toFixed(1))]) }}>
          <VBar data={q} series={[{ key: 'count', label: 'Incidents' }]} onSelect={(l) => openList(`Incidents in ${l}`, filtered.filter((i) => i.quarter === l))} />
        </ChartCard>
        <ChartCard title="Year-wise incident count" table={{ headers: ['Year', 'Incidents', 'YoY %'], rows: y.map((r) => [r.label, r.count, r.growth === null ? '—' : Number(r.growth.toFixed(1))]) }}>
          <VBar data={y} series={[{ key: 'count', label: 'Incidents' }]} onSelect={(l) => openList(`Incidents in ${l}`, filtered.filter((i) => String(i.year) === l))} />
        </ChartCard>
        <ChartCard title="Quarterly average resolution duration (hrs)" table={{ headers: ['Quarter', 'Avg resolution (hrs)', 'Valid'], rows: q.map((r) => [r.label, r.avgRes === null ? '—' : Number(r.avgRes.toFixed(2)), r.resValid]) }}>
          <VBar data={hrsData(q)} series={[{ key: 'avgResH', label: 'Avg resolution (hrs)', color: SERIES[2] }]} />
        </ChartCard>
        <ChartCard title="Yearly average resolution duration (hrs)" table={{ headers: ['Year', 'Avg resolution (hrs)', 'Valid'], rows: y.map((r) => [r.label, r.avgRes === null ? '—' : Number(r.avgRes.toFixed(2)), r.resValid]) }}>
          <VBar data={hrsData(y)} series={[{ key: 'avgResH', label: 'Avg resolution (hrs)', color: SERIES[2] }]} />
        </ChartCard>
        <ChartCard title="SA vs NSA – yearly comparison" table={{ headers: ['Year', 'SA', 'NSA', 'SA %'], rows: y.map((r) => [r.label, r.sa, r.nsa, r.saPct === null ? '—' : Number(r.saPct.toFixed(1))]) }}>
          <VBar data={y} series={[{ key: 'sa', label: 'SA', color: SERIES[0] }, { key: 'nsa', label: 'NSA', color: SERIES[1] }]} />
        </ChartCard>
        <ChartCard title="Quarter-on-quarter growth (%)" table={{ headers: ['Quarter', 'QoQ %'], rows: q.map((r) => [r.label, r.growth === null ? '—' : Number(r.growth.toFixed(1))]) }}>
          <VBar data={q.map((r) => ({ ...r, g: r.growth === null ? null : Number(r.growth.toFixed(1)) }))} series={[{ key: 'g', label: 'QoQ %' }]} formatter={(v) => `${v}%`} />
        </ChartCard>
      </Grid>
      <Section title="Circle & domain yearly trends">
        <Grid>
          {stack('Circle-wise yearly incidents', circleY)}
          {stack('Domain-wise yearly incidents', domainY)}
        </Grid>
      </Section>
      <Grid>
        <Card className="p-4">
          <h3 className="mb-2 text-sm font-semibold text-navy-900">Quarterly performance</h3>
          {periodTable(q, 'Quarter', 'QoQ', (r) => openList(`Incidents in ${r.label}`, filtered.filter((i) => i.quarter === r.key)))}
        </Card>
        <Card className="p-4">
          <h3 className="mb-2 text-sm font-semibold text-navy-900">Yearly performance</h3>
          {periodTable(y, 'Year', 'YoY', (r) => openList(`Incidents in ${r.label}`, filtered.filter((i) => String(i.year) === r.key)))}
        </Card>
      </Grid>
    </RequireData>
  );
}
