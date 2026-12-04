import { useMemo } from 'react';
import { aggregate, byField, groupStats, num, pct, periodSeries } from '../lib/analytics';
import type { Incident } from '../lib/types';
import { useData } from '../store/DataContext';
import { ChartCard, LineTrend, SERIES, ShareBar, VBar } from '../components/charts';
import { useDrill } from '../components/Drill';
import { Grid, RequireData, TopFieldCard } from '../components/shared';
import { Card, Kpi, KpiGrid, Note, PageHeader, Section } from '../components/ui';

const NEG = new Set(['no', 'n', 'false', '0', 'na', 'n/a', 'nil', 'none', '-', 'not applicable']);
/** A flag column counts as "down" when it holds a non-negative value (Yes, 1, a technology name, …). */
export const flagged = (s: string | undefined) => !!s && !NEG.has(s.trim().toLowerCase());

export function isMultiSection(i: Incident) {
  const fibers = ['darkFiber1', 'darkFiber2', 'darkFiber3', 'darkFiber4'].filter((k) => i.v[k]).length;
  return (i.downLinks !== null && i.downLinks > 1) || fibers >= 2;
}

export default function ImpactPage() {
  const { filtered } = useData();
  const { openList } = useDrill();
  const a = useMemo(() => aggregate(filtered), [filtered]);
  const techDown = useMemo(() => filtered.filter((i) => flagged(i.v.technologyDown)), [filtered]);
  const dfDown = useMemo(() => filtered.filter((i) => flagged(i.v.darkFiberLinkDown)), [filtered]);
  const rfms = useMemo(() => filtered.filter((i) => flagged(i.v.rfmsLinkDown)), [filtered]);
  const multi = useMemo(() => filtered.filter(isMultiSection), [filtered]);
  const sa = useMemo(() => filtered.filter((i) => i.impact === 'SA'), [filtered]);

  const months = useMemo(() => {
    const s = periodSeries(filtered, 'month');
    const sums = new Map<string, { sum: number; n: number; df: number; rfms: number; tech: number }>();
    for (const i of filtered) {
      if (!i.month) continue;
      const cur = sums.get(i.month) ?? { sum: 0, n: 0, df: 0, rfms: 0, tech: 0 };
      if (i.downLinks !== null) {
        cur.sum += i.downLinks;
        cur.n++;
      }
      if (flagged(i.v.darkFiberLinkDown)) cur.df++;
      if (flagged(i.v.rfmsLinkDown)) cur.rfms++;
      if (flagged(i.v.technologyDown)) cur.tech++;
      sums.set(i.month, cur);
    }
    return s.map((m) => {
      const x = sums.get(m.key);
      return { label: m.label, downLinks: x?.sum ?? 0, avgDown: x?.n ? Number((x.sum / x.n).toFixed(2)) : null, df: x?.df ?? 0, rfms: x?.rfms ?? 0, tech: x?.tech ?? 0 };
    });
  }, [filtered]);

  const circleImpact = useMemo(() => groupStats(filtered, byField('circle')).slice(0, 15), [filtered]);
  const domainImpact = useMemo(() => groupStats(filtered, byField('domain')).slice(0, 15), [filtered]);
  const totalDownLinks = filtered.reduce((s, i) => s + (i.downLinks ?? 0), 0);

  return (
    <RequireData>
      <PageHeader title="Network Impact Analysis" subtitle="Service impact, outages, fiber and link-down analysis." />
      <KpiGrid>
        <Kpi tone="primary" label="SA incidents" value={num(a.sa)} sub={`SA % ${pct(a.saPct)} (of valid SA/NSA)`} onClick={() => openList('SA incidents', sa)} />
        <Kpi label="Service affecting" value={num(a.serviceAffecting)} sub={pct((a.serviceAffecting / (a.count || 1)) * 100)} />
        <Kpi label="Technology down" value={num(techDown.length)} onClick={() => openList('Technology down', techDown)} />
        <Kpi label="Dark fiber link down" value={num(dfDown.length)} onClick={() => openList('Dark Fiber link down', dfDown)} />
        <Kpi label="RFMS link down" value={num(rfms.length)} onClick={() => openList('RFMS link down', rfms)} />
        <Kpi label="Multi-section outages" value={num(multi.length)} sub={`Total down links ${num(totalDownLinks)}`} onClick={() => openList('Multi-section outages', multi)} />
      </KpiGrid>
      <Grid>
        <Card className="p-4">
          <h3 className="mb-3 text-sm font-semibold text-navy-900">SA vs NSA</h3>
          <ShareBar parts={[{ label: 'SA', value: a.sa, color: SERIES[0] }, { label: 'NSA', value: a.nsa, color: SERIES[1] }, { label: 'Unknown', value: a.count - a.sa - a.nsa, color: '#cbd5e1' }]} />
          <h3 className="mb-3 mt-6 text-sm font-semibold text-navy-900">Service Affecting flag</h3>
          <ShareBar parts={[{ label: 'Yes', value: a.serviceAffecting, color: SERIES[0] }, { label: 'No', value: filtered.filter((i) => i.serviceAffecting === false).length, color: SERIES[1] }, { label: 'Blank/other', value: filtered.filter((i) => i.serviceAffecting === null).length, color: '#cbd5e1' }]} />
          <Note>SA % uses only incidents with a valid SA/NSA value as the denominator.</Note>
        </Card>
        <ChartCard title="Outage flags by month" table={{ headers: ['Month', 'Technology down', 'Dark fiber down', 'RFMS down'], rows: months.map((m) => [m.label, m.tech, m.df, m.rfms]) }}>
          <LineTrend data={months} series={[{ key: 'tech', label: 'Technology down', color: SERIES[0] }, { key: 'df', label: 'Dark fiber down', color: SERIES[1] }, { key: 'rfms', label: 'RFMS down', color: SERIES[2] }]} />
        </ChartCard>
        <ChartCard title="Network impact by circle" subtitle="SA and service-affecting incidents" table={{ headers: ['Circle', 'SA', 'NSA', 'Service affecting'], rows: circleImpact.map((c) => [c.name, c.sa, c.nsa, c.serviceAffecting]) }} height={300}>
          <VBar data={circleImpact.map((c) => ({ ...c, label: c.name }))} series={[{ key: 'sa', label: 'SA', color: SERIES[0] }, { key: 'nsa', label: 'NSA', color: SERIES[1] }]} stacked />
        </ChartCard>
        <ChartCard title="Network impact by domain" table={{ headers: ['Domain', 'SA', 'NSA', 'Service affecting'], rows: domainImpact.map((c) => [c.name, c.sa, c.nsa, c.serviceAffecting]) }} height={300}>
          <VBar data={domainImpact.map((c) => ({ ...c, label: c.name }))} series={[{ key: 'sa', label: 'SA', color: SERIES[0] }, { key: 'nsa', label: 'NSA', color: SERIES[1] }]} stacked />
        </ChartCard>
        <ChartCard title="Down link count trend" subtitle="Total down links per month" table={{ headers: ['Month', 'Total down links', 'Avg per incident'], rows: months.map((m) => [m.label, m.downLinks, m.avgDown ?? '—']) }}>
          <VBar data={months} series={[{ key: 'downLinks', label: 'Down links', color: SERIES[6] }]} />
        </ChartCard>
        <TopFieldCard field="technologyDown" title="Technology-wise outage analysis" incidents={techDown} />
      </Grid>
      <Section title="Fiber, RFMS and location">
        <Grid cols={3}>
          <TopFieldCard field="circle" title="Dark fiber incidents by circle" incidents={dfDown} />
          <TopFieldCard field="darkFiber1" title="Dark fiber details (section 1)" incidents={dfDown.length ? dfDown : filtered} excludeBlank />
          <TopFieldCard field="circle" title="RFMS link down by circle" incidents={rfms} />
          <TopFieldCard field="nmtLocation1" title="NMT Location 1" excludeBlank />
          <TopFieldCard field="nmtLocation2" title="NMT Location 2" excludeBlank />
          <TopFieldCard field="aggCoreLink" title="AGG-Core link" excludeBlank />
          <TopFieldCard field="incidentImpactCC" title="Incident Impact CC" />
          <TopFieldCard field="impactRemark" title="Impact remarks" excludeBlank />
          <TopFieldCard field="circle" title="Multi-section outages by circle" incidents={multi} />
        </Grid>
        <Note>Multi-section outage = Down Link Count &gt; 1, or two or more Dark Fiber detail sections populated. Flags count as “down” when they hold any value other than No/0/NA.</Note>
      </Section>
    </RequireData>
  );
}
