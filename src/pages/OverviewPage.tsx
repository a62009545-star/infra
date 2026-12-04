import { AlertOctagon, CheckCircle2, Clock, Hourglass, Layers, RefreshCw, Repeat, ShieldAlert, Bot, Timer, Zap, Activity } from 'lucide-react';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { aggregate, byField, groupStats, num, pct, periodSeries } from '../lib/analytics';
import { formatHours, monthLabel } from '../lib/parse';
import { useData } from '../store/DataContext';
import { ChartCard, HBar, LineTrend, SERIES, ShareBar, VBar } from '../components/charts';
import { useDrill } from '../components/Drill';
import { Grid, RequireData, TopFieldCard } from '../components/shared';
import { Card, Kpi, KpiGrid, PageHeader } from '../components/ui';

export default function OverviewPage() {
  const { filtered, stats, settings } = useData();
  const { openList } = useDrill();
  const nav = useNavigate();
  const a = useMemo(() => aggregate(filtered, 'All', settings.resolutionThresholdHrs), [filtered, settings.resolutionThresholdHrs]);
  const monthly = useMemo(() => periodSeries(filtered, 'month'), [filtered]);
  const status = useMemo(() => groupStats(filtered, byField('status')), [filtered]);
  const quality = useMemo(() => {
    const c = { resBlank: 0, resInvalid: 0, upBlank: 0, upInvalid: 0, dateBlank: 0, dateInvalid: 0, reopenBlank: 0, impactUnknown: 0 };
    for (const i of filtered) {
      if (i.resState === 'blank') c.resBlank++;
      if (i.resState === 'invalid') c.resInvalid++;
      if (i.upState === 'blank') c.upBlank++;
      if (i.upState === 'invalid') c.upInvalid++;
      if (i.dateState === 'blank') c.dateBlank++;
      if (i.dateState === 'invalid') c.dateInvalid++;
      if (i.reopen === null) c.reopenBlank++;
      if (i.impact === null) c.impactUnknown++;
    }
    return c;
  }, [filtered]);

  const peak = monthly.length ? monthly.reduce((m, x) => (x.count > m.count ? x : m)) : null;
  const last = monthly[monthly.length - 1];
  const totalAm = a.autoCount + a.manualCount;

  return (
    <RequireData>
      <PageHeader title="Network Overview" subtitle="Key incident indicators calculated from all uploaded records (de-duplicated) with the active filters." />
      <KpiGrid>
        <Kpi tone="primary" label="Total Incidents" value={num(a.count)} sub={`${stats.duplicateRows.toLocaleString()} duplicate rows excluded`} icon={<Layers size={16} />} />
        <Kpi label="Open Incidents" value={num(a.open)} sub={pct((a.open / (a.count || 1)) * 100)} icon={<AlertOctagon size={16} />} onClick={() => openList('Open incidents', filtered.filter((i) => i.statusClass === 'Open'))} />
        <Kpi label="Closed Incidents" value={num(a.closed)} sub={pct((a.closed / (a.count || 1)) * 100)} icon={<CheckCircle2 size={16} />} onClick={() => openList('Closed incidents', filtered.filter((i) => i.statusClass === 'Closed'))} />
        <Kpi label="Pending Incidents" value={num(a.pending)} sub={pct((a.pending / (a.count || 1)) * 100)} icon={<Hourglass size={16} />} onClick={() => openList('Pending incidents', filtered.filter((i) => i.statusClass === 'Pending'))} />
        <Kpi label="Service Affecting" value={num(a.serviceAffecting)} sub={`${pct((a.serviceAffecting / (a.count || 1)) * 100)} of incidents`} icon={<Zap size={16} />} onClick={() => openList('Service affecting incidents', filtered.filter((i) => i.serviceAffecting === true))} />
        <Kpi label="SA Incidents" value={num(a.sa)} sub={`SA ${pct(a.saPct)} of ${num(a.sa + a.nsa)} valid`} icon={<ShieldAlert size={16} />} onClick={() => openList('SA incidents', filtered.filter((i) => i.impact === 'SA'))} />
        <Kpi label="NSA Incidents" value={num(a.nsa)} sub={a.sa + a.nsa ? pct((a.nsa / (a.sa + a.nsa)) * 100) : '—'} icon={<Activity size={16} />} onClick={() => openList('NSA incidents', filtered.filter((i) => i.impact === 'NSA'))} />
        <Kpi label="Avg Resolution" value={formatHours(a.avgRes)} sub={`${num(a.resValid)} valid · ${num(a.resMissing)} blank/invalid`} icon={<Timer size={16} />} onClick={() => nav('/resolution')} />
        <Kpi label="Avg Uptime" value={formatHours(a.avgUp)} sub={`${num(a.upValid)} valid · ${num(a.count - a.upValid)} blank/invalid`} icon={<Clock size={16} />} />
        <Kpi label="Reopened Incidents" value={num(a.reopened)} sub={`${pct(a.reopenPct)} reopening rate`} icon={<Repeat size={16} />} onClick={() => nav('/reopen')} />
        <Kpi label="Avg Reopen Count" value={a.avgReopen === null ? '—' : a.avgReopen.toFixed(2)} sub={`${num(a.reopenKnown)} with known count`} icon={<RefreshCw size={16} />} />
        <Kpi
          label="Auto vs Manual"
          value={`${num(a.autoCount)} / ${num(a.manualCount)}`}
          sub={totalAm ? `${pct((a.autoCount / totalAm) * 100)} auto · ${num(a.count - totalAm)} unclassified` : 'Auto/Manual not available'}
          icon={<Bot size={16} />}
        />
      </KpiGrid>

      <Grid>
        <ChartCard
          title="Monthly incident trend"
          subtitle={peak ? `Peak: ${peak.label} (${peak.count.toLocaleString()})${last?.growth != null ? ` · Latest MoM ${last.growth > 0 ? '+' : ''}${last.growth.toFixed(1)}%` : ''}` : undefined}
          table={{ headers: ['Month', 'Incidents', 'SA', 'NSA', 'MoM %'], rows: monthly.map((m) => [m.label, m.count, m.sa, m.nsa, m.growth === null ? '—' : Number(m.growth.toFixed(1))]) }}
        >
          <LineTrend data={monthly} series={[{ key: 'count', label: 'Incidents' }]} />
        </ChartCard>
        <ChartCard title="SA vs NSA by month" table={{ headers: ['Month', 'SA', 'NSA'], rows: monthly.map((m) => [m.label, m.sa, m.nsa]) }}>
          <VBar data={monthly} series={[{ key: 'sa', label: 'SA', color: SERIES[0] }, { key: 'nsa', label: 'NSA', color: SERIES[1] }]} stacked />
        </ChartCard>
      </Grid>

      <Grid cols={3}>
        <TopFieldCard field="circle" title="Top circles" />
        <TopFieldCard field="domain" title="Top domains" />
        <ChartCard title="Status distribution" table={{ headers: ['Status', 'Incidents'], rows: status.map((s) => [s.name, s.count]) }} height={Math.max(200, Math.min(10, status.length) * 26 + 30)}>
          <HBar data={status.slice(0, 10)} onSelect={(n) => openList(`Status: ${n}`, filtered.filter((i) => (i.v.status || '(Blank)') === n))} />
        </ChartCard>
      </Grid>

      <Grid>
        <Card className="p-4">
          <h3 className="mb-3 text-sm font-semibold text-navy-900">Impact mix</h3>
          <div className="space-y-5">
            <div>
              <div className="mb-1.5 text-xs text-slate-500">Incident Impact</div>
              <ShareBar parts={[{ label: 'SA', value: a.sa, color: SERIES[0] }, { label: 'NSA', value: a.nsa, color: SERIES[1] }, { label: 'Unknown/blank', value: a.count - a.sa - a.nsa, color: '#cbd5e1' }]} />
            </div>
            <div>
              <div className="mb-1.5 text-xs text-slate-500">Ticket status class</div>
              <ShareBar parts={[{ label: 'Open', value: a.open, color: SERIES[0] }, { label: 'Pending', value: a.pending, color: SERIES[3] }, { label: 'Closed', value: a.closed, color: SERIES[2] }, { label: 'Unknown', value: a.count - a.open - a.closed - a.pending, color: '#cbd5e1' }]} />
            </div>
            <div>
              <div className="mb-1.5 text-xs text-slate-500">Auto vs Manual</div>
              <ShareBar parts={[{ label: 'Auto', value: a.autoCount, color: SERIES[0] }, { label: 'Manual', value: a.manualCount, color: SERIES[1] }, { label: 'Unclassified', value: a.count - totalAm, color: '#cbd5e1' }]} />
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <h3 className="mb-1 text-sm font-semibold text-navy-900">Data completeness</h3>
          <p className="mb-3 text-xs text-slate-500">Blank and invalid values are excluded from averages and reported here (never treated as zero).</p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500"><th className="py-1">Field</th><th className="text-right">Blank</th><th className="text-right">Invalid</th><th className="text-right">Valid</th></tr>
            </thead>
            <tbody className="tabular-nums">
              {[
                ['Analysis date', quality.dateBlank, quality.dateInvalid],
                ['Resolution Duration', quality.resBlank, quality.resInvalid],
                ['Up Time', quality.upBlank, quality.upInvalid],
                ['Incident Reopen Count', quality.reopenBlank, 0],
                ['Incident Impact (SA/NSA)', quality.impactUnknown, 0],
              ].map(([l, b, inv]) => (
                <tr key={l as string} className="border-t border-slate-100">
                  <td className="py-1.5 text-slate-700">{l}</td>
                  <td className="text-right">{(b as number).toLocaleString()}</td>
                  <td className="text-right text-red-700">{(inv as number).toLocaleString()}</td>
                  <td className="text-right text-emerald-700">{(a.count - (b as number) - (inv as number)).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 text-xs text-slate-500">
            Unique incidents: {stats.uniqueIncidents.toLocaleString()} · total rows: {stats.totalRows.toLocaleString()} · duplicate rows: {stats.duplicateRows.toLocaleString()} · rows without incident key: {stats.rowsWithoutKey.toLocaleString()}
            {monthly.length > 0 && <> · period: {monthLabel(monthly[0].key)} – {monthLabel(monthly[monthly.length - 1].key)}</>}
          </div>
        </Card>
      </Grid>
    </RequireData>
  );
}
