import { useMemo } from 'react';
import { aggregate, num, pct, periodSeries } from '../lib/analytics';
import { useData } from '../store/DataContext';
import { ChartCard, LineTrend, SERIES, VBar } from '../components/charts';
import { incidentColumns, useDrill } from '../components/Drill';
import { Grid, RequireData, TopFieldCard } from '../components/shared';
import { Card, DataTable, Kpi, KpiGrid, Note, PageHeader, Section } from '../components/ui';

export default function ReopenPage() {
  const { filtered } = useData();
  const { openList, openIncident } = useDrill();
  const a = useMemo(() => aggregate(filtered), [filtered]);
  const reopened = useMemo(() => filtered.filter((i) => i.reopen !== null && i.reopen > 0).sort((x, y) => y.reopen! - x.reopen!), [filtered]);
  const series = useMemo(() => periodSeries(filtered, 'month'), [filtered]);
  const dist = useMemo(() => {
    const b: Record<string, number> = { '0': 0, '1': 0, '2': 0, '3': 0, '4+': 0, Blank: 0 };
    for (const i of filtered) {
      if (i.reopen === null) b.Blank++;
      else if (i.reopen >= 4) b['4+']++;
      else b[String(Math.max(0, Math.floor(i.reopen)))]++;
    }
    return Object.entries(b).map(([label, count]) => ({ label, count }));
  }, [filtered]);
  const max = reopened[0]?.reopen ?? null;

  return (
    <RequireData>
      <PageHeader title="Incident Reopening Analysis" subtitle="Reopening % = reopened incidents ÷ total incidents. A blank reopen count is treated as unknown, not zero." />
      <KpiGrid>
        <Kpi tone="primary" label="Reopened incidents" value={num(a.reopened)} onClick={() => openList('Reopened incidents', reopened)} />
        <Kpi label="Reopening %" value={pct(a.reopenPct)} sub={`of ${num(a.count)} incidents`} />
        <Kpi label="Avg reopen count" value={a.avgReopen === null ? '—' : a.avgReopen.toFixed(2)} sub={`${num(a.reopenKnown)} with known count`} />
        <Kpi label="Avg among reopened" value={reopened.length ? (reopened.reduce((s, i) => s + i.reopen!, 0) / reopened.length).toFixed(2) : '—'} />
        <Kpi label="Max reopen count" value={max ?? '—'} />
        <Kpi label="Unknown reopen count" value={num(a.count - a.reopenKnown)} sub="blank / non-numeric" />
      </KpiGrid>
      <Grid>
        <ChartCard title="Reopened incidents trend by month" table={{ headers: ['Month', 'Reopened', 'Total', 'Reopen %'], rows: series.map((s) => [s.label, s.reopened, s.count, Number(s.reopenPct.toFixed(1))]) }}>
          <LineTrend data={series} series={[{ key: 'reopened', label: 'Reopened', color: SERIES[6] }]} />
        </ChartCard>
        <ChartCard title="Reopen count distribution" table={{ headers: ['Reopen count', 'Incidents'], rows: dist.map((d) => [d.label, d.count]) }}>
          <VBar data={dist} series={[{ key: 'count', label: 'Incidents', color: SERIES[6] }]} />
        </ChartCard>
      </Grid>
      <Grid cols={3}>
        <TopFieldCard field="circle" title="Circle-wise reopened incidents" incidents={reopened} />
        <TopFieldCard field="domain" title="Domain-wise reopened incidents" incidents={reopened} />
        <TopFieldCard field="category" title="Category-wise reopened incidents" incidents={reopened} />
        <TopFieldCard field="reopenedBy" title="Reopened by user" incidents={reopened} />
        <TopFieldCard field="nodeName" title="Nodes with reopened incidents" incidents={reopened} excludeBlank />
        <TopFieldCard field="site" title="Sites with reopened incidents" incidents={reopened} excludeBlank />
      </Grid>
      <Section title="Top recurring reopened incidents">
        <Card className="p-4">
          <DataTable
            rows={reopened}
            pageSize={15}
            dense
            onRowClick={openIncident}
            columns={[...incidentColumns.slice(0, 5), incidentColumns[7], { key: 'reopen', header: 'Reopen count', align: 'right', value: (i) => i.reopen, render: (i) => <b>{i.reopen}</b> }, { key: 'by', header: 'Reopened By', value: (i) => i.v.reopenedBy ?? '' }]}
            initialSort={{ key: 'reopen', dir: 'desc' }}
          />
          <Note>Reopen percentages per circle/domain are available in the Circle and Domain modules' breakdown tables.</Note>
        </Card>
      </Section>
    </RequireData>
  );
}
