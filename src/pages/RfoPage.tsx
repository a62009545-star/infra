import { useMemo } from 'react';
import { byField, groupBy, num, pct, periodSeries } from '../lib/analytics';
import { FIELD_BY_KEY } from '../lib/fields';
import type { Incident } from '../lib/types';
import { useData } from '../store/DataContext';
import { ChartCard, LineTrend, SERIES, VBar } from '../components/charts';
import { useDrill } from '../components/Drill';
import { Grid, RequireData, TopFieldCard } from '../components/shared';
import { Card, DataTable, Kpi, KpiGrid, Note, PageHeader, Section } from '../components/ui';

const RFO_FIELDS = ['nocClosure', 'nocRfo', 'autoRfo', 'autoRfoNoc', 'resCatTier1', 'resCatTier2', 'resCatTier3', 'actionTaken', 'remarks'];

/** RFO source: Auto when AUTO RFO (or AUTO_RFO_NOC) present, Manual when only NOC RFO present. */
export function rfoSource(i: Incident): 'Auto RFO' | 'Manual (NOC) RFO' | 'Missing' {
  if (i.v.autoRfo || i.v.autoRfoNoc) return 'Auto RFO';
  if (i.v.nocRfo) return 'Manual (NOC) RFO';
  return 'Missing';
}

export default function RfoPage() {
  const { filtered, settings } = useData();
  const { openList } = useDrill();
  const src = useMemo(() => {
    const g = groupBy(filtered, rfoSource);
    return { auto: g.get('Auto RFO') ?? [], manual: g.get('Manual (NOC) RFO') ?? [], missing: g.get('Missing') ?? [] };
  }, [filtered]);
  const closed = useMemo(() => filtered.filter((i) => i.statusClass === 'Closed'), [filtered]);
  const closedMissing = closed.filter((i) => rfoSource(i) === 'Missing');
  const series = useMemo(() => {
    const s = periodSeries(filtered, 'month');
    const byM = groupBy(filtered.filter((i) => i.month), (i) => i.month!);
    return s.map((m) => {
      const arr = byM.get(m.key) ?? [];
      return { label: m.label, closed: m.closed, auto: arr.filter((i) => rfoSource(i) === 'Auto RFO').length, manual: arr.filter((i) => rfoSource(i) === 'Manual (NOC) RFO').length, missing: arr.filter((i) => rfoSource(i) === 'Missing').length, nocClosure: arr.filter((i) => i.v.nocClosure).length };
    });
  }, [filtered]);

  const availability = RFO_FIELDS.map((k) => {
    const mapped = (settings.fieldMap[k] ?? []).length > 0;
    const present = filtered.filter((i) => i.v[k]).length;
    return { key: k, label: FIELD_BY_KEY[k].label, mapped, present, missing: filtered.length - present, pct: filtered.length ? (present / filtered.length) * 100 : 0 };
  });

  const circleCmp = useMemo(() => {
    const g = groupBy(filtered, byField('circle'));
    return [...g.entries()]
      .map(([name, arr]) => ({
        label: name,
        total: arr.length,
        auto: arr.filter((i) => rfoSource(i) === 'Auto RFO').length,
        manual: arr.filter((i) => rfoSource(i) === 'Manual (NOC) RFO').length,
        missing: arr.filter((i) => rfoSource(i) === 'Missing').length,
      }))
      .sort((a, b) => b.total - a.total);
  }, [filtered]);

  return (
    <RequireData>
      <PageHeader title="RFO & Closure Analysis" subtitle="Reason-for-outage coverage, auto vs manual RFO and closure trends." />
      <KpiGrid>
        <Kpi tone="primary" label="Closed incidents" value={num(closed.length)} />
        <Kpi label="Auto RFO" value={num(src.auto.length)} sub={pct((src.auto.length / (filtered.length || 1)) * 100)} onClick={() => openList('Auto RFO', src.auto)} />
        <Kpi label="Manual (NOC) RFO" value={num(src.manual.length)} sub={pct((src.manual.length / (filtered.length || 1)) * 100)} onClick={() => openList('Manual NOC RFO', src.manual)} />
        <Kpi label="RFO missing" value={num(src.missing.length)} sub={pct((src.missing.length / (filtered.length || 1)) * 100)} onClick={() => openList('RFO missing', src.missing)} />
        <Kpi label="Closed without RFO" value={num(closedMissing.length)} sub={closed.length ? pct((closedMissing.length / closed.length) * 100) + ' of closed' : ''} onClick={() => openList('Closed without RFO', closedMissing)} />
        <Kpi label="NOC closure captured" value={num(filtered.filter((i) => i.v.nocClosure).length)} />
      </KpiGrid>
      <Grid>
        <TopFieldCard field="nocRfo" title="NOC RFO distribution" excludeBlank />
        <TopFieldCard field="autoRfo" title="AUTO RFO distribution" excludeBlank />
        <ChartCard title="Auto vs manual RFO by month" table={{ headers: ['Month', 'Auto', 'Manual', 'Missing'], rows: series.map((s) => [s.label, s.auto, s.manual, s.missing]) }}>
          <VBar data={series} series={[{ key: 'auto', label: 'Auto RFO', color: SERIES[0] }, { key: 'manual', label: 'Manual (NOC) RFO', color: SERIES[1] }, { key: 'missing', label: 'Missing', color: '#9aa3b2' }]} stacked />
        </ChartCard>
        <ChartCard title="Closure trend" table={{ headers: ['Month', 'Closed', 'NOC closure captured'], rows: series.map((s) => [s.label, s.closed, s.nocClosure]) }}>
          <LineTrend data={series} series={[{ key: 'closed', label: 'Closed', color: SERIES[2] }, { key: 'nocClosure', label: 'NOC closure captured', color: SERIES[0] }]} />
        </ChartCard>
        <TopFieldCard field="nocClosure" title="NOC Closure" excludeBlank />
        <TopFieldCard field="autoRfoNoc" title="AUTO_RFO_NOC" excludeBlank />
        <TopFieldCard field="resCatTier1" title="Top RFO categories (Resolution Tier 1)" excludeBlank />
        <TopFieldCard field="resCatTier2" title="Top RFO categories (Resolution Tier 2)" excludeBlank />
      </Grid>
      <Section title="Circle-wise RFO comparison">
        <ChartCard title="RFO source by circle" height={320} table={{ headers: ['Circle', 'Total', 'Auto', 'Manual', 'Missing'], rows: circleCmp.map((c) => [c.label, c.total, c.auto, c.manual, c.missing]) }}>
          <VBar data={circleCmp.slice(0, 15)} series={[{ key: 'auto', label: 'Auto RFO', color: SERIES[0] }, { key: 'manual', label: 'Manual (NOC) RFO', color: SERIES[1] }, { key: 'missing', label: 'Missing', color: '#9aa3b2' }]} stacked />
        </ChartCard>
      </Section>
      <Section title="RFO availability & missing data">
        <Card className="p-4">
          <DataTable
            rows={availability}
            pageSize={20}
            columns={[
              { key: 'label', header: 'Field', value: (r) => r.label, render: (r) => <b className="text-navy-900">{r.label}</b> },
              { key: 'mapped', header: 'Mapped', render: (r) => (r.mapped ? 'Yes' : <span className="text-amber-700">Not mapped</span>) },
              { key: 'present', header: 'Populated', align: 'right', value: (r) => r.present, render: (r) => num(r.present) },
              { key: 'missing', header: 'Blank', align: 'right', value: (r) => r.missing, render: (r) => num(r.missing) },
              { key: 'pct', header: 'Coverage', align: 'right', value: (r) => r.pct, render: (r) => pct(r.pct) },
            ]}
          />
          <Note>Auto RFO = AUTO RFO or AUTO_RFO_NOC populated; Manual = only NOC RFO populated; Missing = none of them.</Note>
        </Card>
      </Section>
    </RequireData>
  );
}
