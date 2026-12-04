import { useMemo, useState } from 'react';
import { aggregate, describe, durationDistribution, num, pct } from '../lib/analytics';
import { formatHours, parseDate } from '../lib/parse';
import { resolveRaw } from '../lib/process';
import { useData } from '../store/DataContext';
import { ChartCard, SERIES, VBar } from '../components/charts';
import { incidentColumns, useDrill } from '../components/Drill';
import { GroupTableCard, Grid, RequireData, TopFieldCard } from '../components/shared';
import { Badge, Button, Card, DataTable, Kpi, KpiGrid, Note, PageHeader, Section } from '../components/ui';
import type { Incident } from '../lib/types';

export default function ResolutionPage() {
  const { filtered, settings, updateSettings } = useData();
  const { openList, openIncident } = useDrill();
  const [thr, setThr] = useState(String(settings.resolutionThresholdHrs));
  const [crit, setCrit] = useState(String(settings.criticalThresholdHrs));
  const T = settings.resolutionThresholdHrs;
  const C = settings.criticalThresholdHrs;

  const resValues = useMemo(() => filtered.filter((i) => i.resHrs !== null).map((i) => i.resHrs!), [filtered]);
  const upValues = useMemo(() => filtered.filter((i) => i.upHrs !== null).map((i) => i.upHrs!), [filtered]);
  const d = useMemo(() => describe(resValues), [resValues]);
  const du = useMemo(() => describe(upValues), [upValues]);
  const a = useMemo(() => aggregate(filtered, 'All', T), [filtered, T]);
  const dist = useMemo(() => durationDistribution(resValues), [resValues]);
  const upDist = useMemo(() => durationDistribution(upValues), [upValues]);
  const delayed = useMemo(() => filtered.filter((i) => i.resHrs !== null && i.resHrs > T).sort((x, y) => y.resHrs! - x.resHrs!), [filtered, T]);
  const critical = delayed.filter((i) => i.resHrs! > C);
  const longest = delayed.length ? delayed.slice(0, 50) : [...filtered].filter((i) => i.resHrs !== null).sort((x, y) => y.resHrs! - x.resHrs!).slice(0, 50);
  const resBlank = filtered.filter((i) => i.resState === 'blank').length;
  const resInvalid = filtered.filter((i) => i.resState === 'invalid').length;

  const reopenCmp = useMemo(() => {
    const re = aggregate(filtered.filter((i) => i.reopen !== null && i.reopen > 0), 'Reopened');
    const nre = aggregate(filtered.filter((i) => i.reopen === 0), 'Not reopened');
    return [re, nre].map((r) => ({ label: r.name, v: r.avgRes === null ? null : Number(r.avgRes.toFixed(2)), n: r.resValid }));
  }, [filtered]);

  const holdValues = filtered.filter((i) => i.holdHrs !== null).map((i) => i.holdHrs!);
  const etr = useMemo(() => {
    let withEtr = 0;
    let breached = 0;
    const list: Incident[] = [];
    for (const i of filtered) {
      const e = parseDate(resolveRaw(i.data, settings.fieldMap.lastEtrTime), settings.dateOrder);
      if (e === null) continue;
      withEtr++;
      const start = parseDate(resolveRaw(i.data, settings.fieldMap.actualIncidentTime), settings.dateOrder);
      const restore = start !== null && i.resHrs !== null ? start + i.resHrs * 3600000 : null;
      if (restore !== null && restore > e) {
        breached++;
        list.push(i);
      }
    }
    return { withEtr, breached, list };
  }, [filtered, settings.fieldMap, settings.dateOrder]);

  const saveThresholds = () => {
    const t = Number(thr);
    const c = Number(crit);
    if (!(t > 0) || !(c > 0)) return alert('Thresholds must be positive numbers of hours.');
    void updateSettings({ resolutionThresholdHrs: t, criticalThresholdHrs: Math.max(c, t) });
  };

  const sevBadge = (i: Incident) => (i.resHrs! > C ? <Badge tone="red">Critical</Badge> : i.resHrs! > T ? <Badge tone="amber">Delayed</Badge> : <Badge tone="green">Within</Badge>);

  return (
    <RequireData>
      <PageHeader
        title="Resolution & SLA Analytics"
        subtitle="Resolution Duration and Up Time are standardized to hours and analysed separately. Blank/invalid values are excluded from averages."
        actions={
          <Card className="flex items-center gap-2 px-3 py-2 text-xs">
            <span className="text-slate-500">Delayed &gt;</span>
            <input value={thr} onChange={(e) => setThr(e.target.value)} className="w-14 rounded border border-slate-200 px-1.5 py-1 text-right" />
            <span className="text-slate-500">h · Critical &gt;</span>
            <input value={crit} onChange={(e) => setCrit(e.target.value)} className="w-14 rounded border border-slate-200 px-1.5 py-1 text-right" />
            <span className="text-slate-500">h</span>
            <Button size="sm" variant="primary" onClick={saveThresholds}>Apply</Button>
          </Card>
        }
      />
      <KpiGrid>
        <Kpi tone="primary" label="Avg Resolution" value={formatHours(d.mean)} sub={`${num(d.n)} valid values`} />
        <Kpi label="Median / P90" value={formatHours(d.median)} sub={`P90 ${formatHours(d.p90)}`} />
        <Kpi label="Longest" value={formatHours(d.max)} />
        <Kpi label={`Delayed (> ${T}h)`} value={num(delayed.length)} sub={d.n ? `${pct((delayed.length / d.n) * 100)} of valid` : ''} onClick={() => openList(`Resolution > ${T}h`, delayed)} />
        <Kpi label={`Critical (> ${C}h)`} value={num(critical.length)} onClick={() => openList(`Resolution > ${C}h`, critical)} />
        <Kpi label="Blank / invalid" value={`${num(resBlank)} / ${num(resInvalid)}`} sub="Resolution Duration values" />
        <Kpi label="Avg Uptime" value={formatHours(du.mean)} sub={`${num(du.n)} valid · median ${formatHours(du.median)}`} />
        <Kpi label="Avg Holdover" value={formatHours(holdValues.length ? holdValues.reduce((x, y) => x + y, 0) / holdValues.length : null)} sub={`${num(holdValues.length)} with holdover`} />
        <Kpi label="ETR captured" value={num(etr.withEtr)} sub="Last ETR Time present" />
        <Kpi label="ETR exceeded" value={num(etr.breached)} sub="Start + resolution > Last ETR" onClick={() => openList('Restoration later than Last ETR', etr.list)} />
        <Kpi label="Closed incidents" value={num(a.closed)} />
        <Kpi label="Outlier fence" value={formatHours(d.upperFence)} sub="Q3 + 1.5×IQR" />
      </KpiGrid>

      <Grid>
        <ChartCard title="Resolution duration distribution" subtitle={`${num(d.n)} incidents with a valid duration`} table={{ headers: ['Bucket', 'Incidents'], rows: dist.map((x) => [x.name, x.count]) }}>
          <VBar data={dist.map((x) => ({ label: x.name, count: x.count }))} series={[{ key: 'count', label: 'Incidents' }]} />
        </ChartCard>
        <ChartCard title="Up Time distribution" subtitle="Independent of resolution duration" table={{ headers: ['Bucket', 'Incidents'], rows: upDist.map((x) => [x.name, x.count]) }}>
          <VBar data={upDist.map((x) => ({ label: x.name, count: x.count }))} series={[{ key: 'count', label: 'Incidents', color: SERIES[2] }]} />
        </ChartCard>
        <TopFieldCard field="circle" metric="avgRes" title="Average resolution duration by circle" n={15} />
        <TopFieldCard field="domain" metric="avgRes" title="Average resolution duration by domain" n={15} />
      </Grid>

      <Section title="Resolution categories">
        <Grid cols={3}>
          <TopFieldCard field="resCatTier1" title="Resolution Category Tier 1" />
          <TopFieldCard field="resCatTier2" title="Resolution Category Tier 2" />
          <TopFieldCard field="resCatTier3" title="Resolution Category Tier 3" />
          <TopFieldCard field="resolvedBy" title="Resolved By" />
          <TopFieldCard field="resolution" title="Resolution" excludeBlank />
          <TopFieldCard field="actionTaken" title="Action Taken To Resolve" excludeBlank />
          <TopFieldCard field="reasonForDelay" title="Reason For Delay" excludeBlank />
          <TopFieldCard field="status" title="Status" />
          <TopFieldCard field="statusReason" title="Status Reason" />
        </Grid>
      </Section>

      <Grid>
        <ChartCard title="Reopened vs not reopened – avg resolution (hrs)" table={{ headers: ['Group', 'Avg resolution (hrs)', 'Valid values'], rows: reopenCmp.map((r) => [r.label, r.v ?? '—', r.n]) }} height={220}>
          <VBar data={reopenCmp} series={[{ key: 'v', label: 'Avg resolution (hrs)', color: SERIES[6] }]} />
        </ChartCard>
        <GroupTableCard field="resCatTier1" title="Resolution Category Tier 1 – performance" compact extra={[{ key: 'avgRes', header: 'Avg Resolution', align: 'right', value: (r) => r.avgRes, render: (r) => formatHours(r.avgRes) }, { key: 'del', header: `> ${T}h`, align: 'right', value: (r) => r.delayed }]} />
      </Grid>

      <Section title={delayed.length ? `Incidents with extended resolution duration (> ${T}h)` : 'Longest-running incidents'}>
        <Card className="p-4">
          <DataTable
            rows={longest}
            pageSize={15}
            dense
            onRowClick={openIncident}
            columns={[
              ...incidentColumns.slice(0, 6),
              { key: 'res', header: 'Resolution', align: 'right', value: (i) => i.resHrs, render: (i) => <b>{formatHours(i.resHrs)}</b> },
              { key: 'sev', header: 'SLA', render: sevBadge },
              { key: 'delay', header: 'Reason For Delay', value: (i) => i.v.reasonForDelay ?? '' },
            ]}
            initialSort={{ key: 'res', dir: 'desc' }}
          />
          <Note>Showing the 50 longest. Use the KPI cards to open the complete delayed list, or the Explorer to export.</Note>
        </Card>
      </Section>
    </RequireData>
  );
}
