import { useMemo, useState } from 'react';
import { byField, describe, groupStats, num, pct, periodSeries, recurring } from '../lib/analytics';
import { formatHours } from '../lib/parse';
import { useData } from '../store/DataContext';
import { ChartCard, VBar } from '../components/charts';
import { incidentColumns, useDrill } from '../components/Drill';
import { Grid, RequireData, TopFieldCard } from '../components/shared';
import { Card, DataTable, Kpi, KpiGrid, Note, PageHeader, Section, Select } from '../components/ui';

function concentration(counts: number[]) {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return { top3: null, hhi: null };
  const sorted = [...counts].sort((a, b) => b - a);
  const top3 = (sorted.slice(0, 3).reduce((a, b) => a + b, 0) / total) * 100;
  const hhi = sorted.reduce((a, c) => a + ((c / total) * 100) ** 2, 0);
  return { top3, hhi };
}

export default function AdvancedPage() {
  const { filtered } = useData();
  const { openList, openIncident } = useDrill();
  const [minRepeat, setMinRepeat] = useState('3');
  const mr = Number(minRepeat);

  const circles = useMemo(() => groupStats(filtered, byField('circle')), [filtered]);
  const domains = useMemo(() => groupStats(filtered, byField('domain')), [filtered]);
  const cc = concentration(circles.map((c) => c.count));
  const dc = concentration(domains.map((c) => c.count));
  const res = useMemo(() => describe(filtered.filter((i) => i.resHrs !== null).map((i) => i.resHrs!)), [filtered]);
  const outliers = useMemo(() => (res.upperFence === null ? [] : filtered.filter((i) => i.resHrs !== null && i.resHrs > res.upperFence!).sort((a, b) => b.resHrs! - a.resHrs!)), [filtered, res.upperFence]);
  const nodes = useMemo(() => recurring(filtered, 'nodeName', mr), [filtered, mr]);
  const sites = useMemo(() => recurring(filtered, 'site', mr), [filtered, mr]);
  const alarms = useMemo(() => recurring(filtered, 'alarmName', mr), [filtered, mr]);
  const months = useMemo(() => periodSeries(filtered, 'month'), [filtered]);
  const years = useMemo(() => periodSeries(filtered, 'year'), [filtered]);

  // same month in previous year comparison
  const yoyMonths = useMemo(() => {
    const byKey = new Map(months.map((m) => [m.key, m]));
    return months.map((m) => {
      const [y, mm] = m.key.split('-');
      const prev = byKey.get(`${+y - 1}-${mm}`);
      return { label: m.label, current: m.count, previousYear: prev ? prev.count : null, growth: prev && prev.count ? ((m.count - prev.count) / prev.count) * 100 : null };
    });
  }, [months]);

  const repeatTable = (rows: typeof nodes, label: string, field: string) => (
    <DataTable
      rows={rows}
      pageSize={10}
      dense
      initialSort={{ key: 'count', dir: 'desc' }}
      onRowClick={(r) => openList(`${label}: ${r.name}`, filtered.filter((i) => i.v[field] === r.name))}
      columns={[
        { key: 'name', header: label, value: (r) => r.name, render: (r) => <b className="text-navy-900">{r.name}</b> },
        { key: 'count', header: 'Incidents', align: 'right', value: (r) => r.count },
        { key: 'sa', header: 'SA', align: 'right', value: (r) => r.sa },
        { key: 'reo', header: 'Reopened', align: 'right', value: (r) => r.reopened },
        { key: 'avg', header: 'Avg Res', align: 'right', value: (r) => r.avgRes, render: (r) => formatHours(r.avgRes) },
      ]}
    />
  );

  return (
    <RequireData>
      <PageHeader
        title="Advanced Analytics"
        subtitle="Concentration, outliers and recurrence patterns."
        actions={<Select label="Repeat threshold (≥ incidents)" value={minRepeat} onChange={setMinRepeat} options={['2', '3', '5', '10'].map((v) => ({ value: v, label: v }))} />}
      />
      <KpiGrid>
        <Kpi tone="primary" label="Top-3 circle share" value={pct(cc.top3)} sub={`HHI ${cc.hhi === null ? '—' : cc.hhi.toFixed(0)} (≥ 2500 = concentrated)`} />
        <Kpi label="Top-3 domain share" value={pct(dc.top3)} sub={`HHI ${dc.hhi === null ? '—' : dc.hhi.toFixed(0)}`} />
        <Kpi label="Resolution outliers" value={num(outliers.length)} sub={`> ${formatHours(res.upperFence)} (Q3 + 1.5×IQR)`} onClick={() => openList('Resolution duration outliers', outliers)} />
        <Kpi label="Repeat nodes" value={num(nodes.length)} sub={`≥ ${mr} incidents`} />
        <Kpi label="Repeat sites" value={num(sites.length)} sub={`≥ ${mr} incidents`} />
        <Kpi label="Recurring alarms" value={num(alarms.length)} sub={`≥ ${mr} incidents`} />
      </KpiGrid>
      <Grid cols={3}>
        <TopFieldCard field="category" title="Top 10 incident categories" />
        <TopFieldCard field="alarmName" title="Top 10 recurring alarms" excludeBlank />
        <TopFieldCard field="site" title="Top 10 impacted sites" excludeBlank />
        <TopFieldCard field="vendor" title="Top 10 vendors by volume" excludeBlank />
        <TopFieldCard field="circle" title="Incident concentration by circle" n={15} />
        <TopFieldCard field="domain" title="Incident concentration by domain" n={15} />
      </Grid>
      <Grid>
        <ChartCard title="Month-on-month performance" table={{ headers: ['Month', 'Incidents', 'MoM %'], rows: months.map((m) => [m.label, m.count, m.growth === null ? '—' : Number(m.growth.toFixed(1))]) }}>
          <VBar data={months.map((m) => ({ label: m.label, g: m.growth === null ? null : Number(m.growth.toFixed(1)) }))} series={[{ key: 'g', label: 'MoM %' }]} formatter={(v) => `${v}%`} />
        </ChartCard>
        <ChartCard title="Year-on-year performance (same month)" subtitle="Each month compared with the same month of the previous year" table={{ headers: ['Month', 'Incidents', 'Same month last year', 'YoY %'], rows: yoyMonths.map((m) => [m.label, m.current, m.previousYear ?? '—', m.growth === null ? '—' : Number(m.growth.toFixed(1))]) }}>
          <VBar data={yoyMonths} series={[{ key: 'current', label: 'This year' }, { key: 'previousYear', label: 'Previous year' }]} />
        </ChartCard>
      </Grid>
      <Note>Years covered: {years.map((y) => `${y.label} (${y.count.toLocaleString()}${y.growth !== null ? `, ${y.growth > 0 ? '+' : ''}${y.growth.toFixed(1)}% YoY` : ''})`).join(' · ') || '—'}</Note>
      <Section title="Repeated incidents">
        <Grid cols={3}>
          <Card className="p-4"><h3 className="mb-2 text-sm font-semibold text-navy-900">Same node</h3>{repeatTable(nodes, 'Node', 'nodeName')}</Card>
          <Card className="p-4"><h3 className="mb-2 text-sm font-semibold text-navy-900">Same site</h3>{repeatTable(sites, 'Site', 'site')}</Card>
          <Card className="p-4"><h3 className="mb-2 text-sm font-semibold text-navy-900">Same alarm</h3>{repeatTable(alarms, 'Alarm', 'alarmName')}</Card>
        </Grid>
      </Section>
      <Section title="Resolution duration outliers">
        <Card className="p-4">
          <DataTable rows={outliers} pageSize={10} dense onRowClick={openIncident} columns={incidentColumns} initialSort={{ key: 'res', dir: 'desc' }} />
          <Note>Median {formatHours(res.median)}, Q1 {formatHours(res.q1)}, Q3 {formatHours(res.q3)}; outliers exceed Q3 + 1.5 × IQR.</Note>
        </Card>
      </Section>
    </RequireData>
  );
}
