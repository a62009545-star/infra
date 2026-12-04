import { useMemo, useState } from 'react';
import { byField, crossTab, fixed, groupStats, num, pct, periodSeries } from '../lib/analytics';
import { formatHours, monthLabel } from '../lib/parse';
import { fieldLabel } from '../lib/process';
import { useData } from '../store/DataContext';
import { ChartCard, colorFor, LineTrend, SERIES, VBar } from '../components/charts';
import { useDrill } from '../components/Drill';
import { Grid, RequireData } from '../components/shared';
import { Card, DataTable, Kpi, KpiGrid, MultiSelect, PageHeader, Section, Select } from '../components/ui';

const DIMS = [
  { value: 'circle', label: 'Circle' },
  { value: 'domain', label: 'Domain' },
  { value: 'category', label: 'Category' },
  { value: 'region', label: 'Region' },
  { value: 'vendor', label: 'Vendor' },
  { value: 'equipmentType', label: 'Equipment Type' },
];

export default function MonthlyPage() {
  const { filtered, settings } = useData();
  const { openList } = useDrill();
  const series = useMemo(() => periodSeries(filtered, 'month', settings.resolutionThresholdHrs), [filtered, settings.resolutionThresholdHrs]);
  const withData = series.filter((s) => s.count > 0);
  const highest = withData.length ? withData.reduce((m, x) => (x.count > m.count ? x : m)) : null;
  const lowest = series.length ? series.reduce((m, x) => (x.count < m.count ? x : m)) : null;
  const avgPerMonth = series.length ? series.reduce((a, b) => a + b.count, 0) / series.length : null;
  const latest = series[series.length - 1];

  const circleX = useMemo(() => crossTab(filtered, 'month', byField('circle')), [filtered]);
  const domainX = useMemo(() => crossTab(filtered, 'month', byField('domain')), [filtered]);
  const catX = useMemo(() => crossTab(filtered, 'month', byField('category')), [filtered]);

  const [compare, setCompare] = useState<string[]>([]);
  const [cmpDim, setCmpDim] = useState('circle');
  const monthOptions = series.map((s) => ({ value: s.key, label: s.label }));
  const cmpMonths = compare.length ? [...compare].sort() : series.slice(-2).map((s) => s.key);
  const cmpRows = series.filter((s) => cmpMonths.includes(s.key));
  const cmpDimData = useMemo(() => {
    const inSel = filtered.filter((i) => i.month && cmpMonths.includes(i.month));
    const top = groupStats(inSel, byField(cmpDim)).slice(0, 12).map((r) => r.name);
    return top.map((name) => {
      const row: Record<string, string | number> = { label: name };
      for (const m of cmpMonths) row[monthLabel(m)] = inSel.filter((i) => i.month === m && (i.v[cmpDim] || '(Blank)') === name).length;
      return row;
    });
  }, [filtered, cmpMonths, cmpDim]);

  const openMonth = (label: string) => {
    const s = series.find((x) => x.label === label);
    if (s) openList(`Incidents in ${s.label}`, filtered.filter((i) => i.month === s.key));
  };

  const stackCard = (title: string, x: { data: Record<string, string | number>[]; columns: string[] }) => (
    <ChartCard title={title} subtitle="Top 8 values, remaining grouped as Others" height={300} table={{ headers: ['Month', ...x.columns], rows: x.data.map((r) => [r.label as string, ...x.columns.map((c) => r[c] as number)]) }}>
      <VBar data={x.data} series={x.columns.map((c, i) => ({ key: c, color: colorFor(c, i) }))} stacked onSelect={openMonth} />
    </ChartCard>
  );

  return (
    <RequireData>
      <PageHeader title="Monthly Analytics" subtitle={`Month-wise analysis based on “${fieldLabel(settings.primaryDateField)}”. Change the date field in the header.`} />
      <KpiGrid>
        <Kpi tone="primary" label="Months covered" value={num(series.length)} sub={series.length ? `${series[0].label} – ${latest.label}` : ''} />
        <Kpi label="Highest month" value={highest ? highest.label : '—'} sub={highest ? `${highest.count.toLocaleString()} incidents` : ''} onClick={highest ? () => openMonth(highest.label) : undefined} />
        <Kpi label="Lowest month" value={lowest ? lowest.label : '—'} sub={lowest ? `${lowest.count.toLocaleString()} incidents` : ''} />
        <Kpi label="Avg incidents / month" value={avgPerMonth === null ? '—' : avgPerMonth.toFixed(1)} />
        <Kpi label="Latest month" value={latest ? num(latest.count) : '—'} sub={latest ? latest.label : ''} />
        <Kpi label="Latest MoM change" value={latest?.growth == null ? 'n/a' : `${latest.growth > 0 ? '+' : ''}${latest.growth.toFixed(1)}%`} sub="Only when previous month > 0" />
      </KpiGrid>

      <Grid>
        <ChartCard title="Total, open and closed incidents per month" table={{ headers: ['Month', 'Total', 'Open', 'Closed', 'Pending'], rows: series.map((s) => [s.label, s.count, s.open, s.closed, s.pending]) }}>
          <LineTrend data={series} series={[{ key: 'count', label: 'Total', color: SERIES[0] }, { key: 'open', label: 'Open', color: SERIES[1] }, { key: 'closed', label: 'Closed', color: SERIES[2] }, { key: 'pending', label: 'Pending', color: SERIES[3] }]} />
        </ChartCard>
        <ChartCard title="SA vs NSA trend" table={{ headers: ['Month', 'SA', 'NSA', 'SA %'], rows: series.map((s) => [s.label, s.sa, s.nsa, s.saPct === null ? '—' : Number(s.saPct.toFixed(1))]) }}>
          <LineTrend data={series} series={[{ key: 'sa', label: 'SA', color: SERIES[0] }, { key: 'nsa', label: 'NSA', color: SERIES[1] }]} />
        </ChartCard>
        <ChartCard title="Average resolution duration by month (hrs)" subtitle="Blank/invalid durations excluded" table={{ headers: ['Month', 'Avg resolution (hrs)', 'Valid', 'Blank/invalid'], rows: series.map((s) => [s.label, s.avgRes === null ? '—' : Number(s.avgRes.toFixed(2)), s.resValid, s.resMissing]) }}>
          <VBar data={series.map((s) => ({ ...s, avgResH: s.avgRes === null ? null : Number(s.avgRes.toFixed(2)) }))} series={[{ key: 'avgResH', label: 'Avg resolution (hrs)' }]} formatter={(v) => `${v}`} onSelect={openMonth} />
        </ChartCard>
        <ChartCard title="Average uptime by month (hrs)" subtitle="Separate metric from resolution duration" table={{ headers: ['Month', 'Avg uptime (hrs)', 'Valid'], rows: series.map((s) => [s.label, s.avgUp === null ? '—' : Number(s.avgUp.toFixed(2)), s.upValid]) }}>
          <VBar data={series.map((s) => ({ ...s, avgUpH: s.avgUp === null ? null : Number(s.avgUp.toFixed(2)) }))} series={[{ key: 'avgUpH', label: 'Avg uptime (hrs)', color: SERIES[2] }]} />
        </ChartCard>
        <ChartCard title="Reopened incidents by month" table={{ headers: ['Month', 'Reopened', 'Reopen %'], rows: series.map((s) => [s.label, s.reopened, Number(s.reopenPct.toFixed(1))]) }}>
          <VBar data={series} series={[{ key: 'reopened', label: 'Reopened', color: SERIES[6] }]} onSelect={openMonth} />
        </ChartCard>
        <ChartCard title="Month-on-month growth (%)" subtitle="Computed only where the previous month's count is non-zero" table={{ headers: ['Month', 'Incidents', 'MoM %'], rows: series.map((s) => [s.label, s.count, s.growth === null ? '—' : Number(s.growth.toFixed(1))]) }}>
          <VBar data={series.map((s) => ({ ...s, g: s.growth === null ? null : Number(s.growth.toFixed(1)) }))} series={[{ key: 'g', label: 'MoM %', color: SERIES[0] }]} formatter={(v) => `${v}%`} />
        </ChartCard>
      </Grid>

      <Section title="Distribution by month">
        <Grid>
          {stackCard('Circle-wise monthly distribution', circleX)}
          {stackCard('Domain-wise monthly distribution', domainX)}
        </Grid>
        <Grid cols={1}>{stackCard('Category-wise monthly analysis', catX)}</Grid>
      </Section>

      <Section title="Month comparison" subtitle="Select two or more months (defaults to the latest two).">
        <Card className="mb-4 p-4">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <MultiSelect label="Months to compare" options={monthOptions} value={compare} onChange={setCompare} width="w-72" />
            <Select label="Breakdown by" value={cmpDim} onChange={setCmpDim} options={DIMS} />
          </div>
          <DataTable
            rows={cmpRows}
            pageSize={24}
            columns={[
              { key: 'label', header: 'Month', value: (r) => r.key, render: (r) => <b className="text-navy-900">{r.label}</b> },
              { key: 'count', header: 'Incidents', align: 'right', value: (r) => r.count, render: (r) => num(r.count) },
              { key: 'g', header: 'MoM', align: 'right', value: (r) => r.growth, render: (r) => (r.growth === null ? 'n/a' : `${r.growth > 0 ? '+' : ''}${r.growth.toFixed(1)}%`) },
              { key: 'open', header: 'Open', align: 'right', value: (r) => r.open },
              { key: 'closed', header: 'Closed', align: 'right', value: (r) => r.closed },
              { key: 'sa', header: 'SA', align: 'right', value: (r) => r.sa },
              { key: 'nsa', header: 'NSA', align: 'right', value: (r) => r.nsa },
              { key: 'saPct', header: 'SA %', align: 'right', value: (r) => r.saPct, render: (r) => pct(r.saPct) },
              { key: 'res', header: 'Avg Resolution', align: 'right', value: (r) => r.avgRes, render: (r) => formatHours(r.avgRes) },
              { key: 'up', header: 'Avg Uptime', align: 'right', value: (r) => r.avgUp, render: (r) => formatHours(r.avgUp) },
              { key: 'reo', header: 'Reopened', align: 'right', value: (r) => r.reopened },
              { key: 'del', header: `> ${settings.resolutionThresholdHrs}h`, align: 'right', value: (r) => r.delayed },
            ]}
          />
        </Card>
        <ChartCard
          title={`Selected months by ${DIMS.find((d) => d.value === cmpDim)?.label}`}
          height={320}
          table={{ headers: ['Value', ...cmpMonths.map(monthLabel)], rows: cmpDimData.map((r) => [r.label as string, ...cmpMonths.map((m) => r[monthLabel(m)] as number)]) }}
        >
          <VBar data={cmpDimData} series={cmpMonths.slice(0, 8).map((m, i) => ({ key: monthLabel(m), color: SERIES[i] }))} />
        </ChartCard>
      </Section>

      <Section title="Month-on-month performance table">
        <Card className="p-4">
          <DataTable
            rows={[...series].reverse()}
            pageSize={12}
            columns={[
              { key: 'label', header: 'Month', value: (r) => r.key, render: (r) => <b className="text-navy-900">{r.label}</b> },
              { key: 'count', header: 'Incidents', align: 'right', value: (r) => r.count, render: (r) => num(r.count) },
              { key: 'g', header: 'MoM', align: 'right', value: (r) => r.growth, render: (r) => (r.growth === null ? 'n/a' : `${r.growth > 0 ? '▲' : r.growth < 0 ? '▼' : ''} ${Math.abs(r.growth).toFixed(1)}%`) },
              { key: 'sa', header: 'SA', align: 'right', value: (r) => r.sa },
              { key: 'nsa', header: 'NSA', align: 'right', value: (r) => r.nsa },
              { key: 'res', header: 'Avg Res (hrs)', align: 'right', value: (r) => r.avgRes, render: (r) => fixed(r.avgRes) },
              { key: 'up', header: 'Avg Up (hrs)', align: 'right', value: (r) => r.avgUp, render: (r) => fixed(r.avgUp) },
              { key: 'reo', header: 'Reopened', align: 'right', value: (r) => r.reopened },
            ]}
            onRowClick={(r) => openList(`Incidents in ${r.label}`, filtered.filter((i) => i.month === r.key))}
          />
        </Card>
      </Section>
    </RequireData>
  );
}
