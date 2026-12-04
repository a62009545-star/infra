import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { byField, groupStats, num, pct } from '../lib/analytics';
import { useData } from '../store/DataContext';
import { ChartCard, HBar, SERIES, VBar } from '../components/charts';
import { useDrill } from '../components/Drill';
import { groupColumns, Grid, RequireData, TopFieldCard } from '../components/shared';
import { Card, DataTable, PageHeader, Section } from '../components/ui';

type Level = 'region' | 'circle' | 'site';
const LABEL: Record<Level, string> = { region: 'Region', circle: 'Circle', site: 'Site' };

export default function CirclePage() {
  const { filtered, settings } = useData();
  const { openList } = useDrill();
  const [path, setPath] = useState<{ region?: string; circle?: string }>({});

  const circles = useMemo(() => groupStats(filtered, byField('circle'), settings.resolutionThresholdHrs), [filtered, settings.resolutionThresholdHrs]);
  const top = circles.slice(0, 15);

  const level: Level = path.circle !== undefined ? 'site' : path.region !== undefined ? 'circle' : 'region';
  const scoped = useMemo(
    () =>
      filtered.filter(
        (i) => (path.region === undefined || (i.v.region || '(Blank)') === path.region) && (path.circle === undefined || (i.v.circle || '(Blank)') === path.circle),
      ),
    [filtered, path],
  );
  const drillRows = useMemo(() => groupStats(scoped, byField(level), settings.resolutionThresholdHrs), [scoped, level, settings.resolutionThresholdHrs]);

  const drill = (name: string) => {
    if (level === 'region') setPath({ region: name });
    else if (level === 'circle') setPath({ ...path, circle: name });
    else openList(`Site: ${name}`, scoped.filter((i) => (i.v.site || '(Blank)') === name));
  };

  return (
    <RequireData>
      <PageHeader title="Circle & Region Analysis" subtitle="Drill down from Region → Circle → Site; click a site to list its incidents." />

      <Section title="Drill-down">
        <Card className="p-4">
          <div className="mb-3 flex flex-wrap items-center gap-1 text-sm">
            <button className={`rounded px-2 py-0.5 ${level === 'region' ? 'bg-navy-900 text-white' : 'text-accent-500 hover:underline'}`} onClick={() => setPath({})}>
              All regions
            </button>
            {path.region !== undefined && (
              <>
                <ChevronRight size={14} className="text-slate-400" />
                <button className={`rounded px-2 py-0.5 ${level === 'circle' ? 'bg-navy-900 text-white' : 'text-accent-500 hover:underline'}`} onClick={() => setPath({ region: path.region })}>
                  {path.region}
                </button>
              </>
            )}
            {path.circle !== undefined && (
              <>
                <ChevronRight size={14} className="text-slate-400" />
                <span className="rounded bg-navy-900 px-2 py-0.5 text-white">{path.circle}</span>
              </>
            )}
            <span className="ml-auto text-xs text-slate-500">
              {num(scoped.length)} incidents · {drillRows.length} {LABEL[level].toLowerCase()}s
            </span>
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
            <div className="xl:col-span-2" style={{ height: Math.max(240, Math.min(drillRows.length, 15) * 26 + 30) }}>
              <HBar data={drillRows.slice(0, 15)} onSelect={drill} />
            </div>
            <div className="xl:col-span-3">
              <DataTable rows={drillRows} columns={groupColumns({ label: LABEL[level] })} onRowClick={(r) => drill(r.name)} dense />
            </div>
          </div>
        </Card>
      </Section>

      <Grid>
        <ChartCard title="Circle-wise total incidents" table={{ headers: ['Circle', 'Incidents'], rows: circles.map((c) => [c.name, c.count]) }} height={320}>
          <VBar data={top.map((c) => ({ ...c, label: c.name }))} series={[{ key: 'count', label: 'Incidents' }]} onSelect={(n) => openList(`Circle: ${n}`, filtered.filter((i) => (i.v.circle || '(Blank)') === n))} />
        </ChartCard>
        <ChartCard title="SA / NSA distribution by circle" table={{ headers: ['Circle', 'SA', 'NSA', 'SA %'], rows: circles.map((c) => [c.name, c.sa, c.nsa, c.saPct === null ? '—' : Number(c.saPct.toFixed(1))]) }} height={320}>
          <VBar data={top.map((c) => ({ ...c, label: c.name }))} series={[{ key: 'sa', label: 'SA', color: SERIES[0] }, { key: 'nsa', label: 'NSA', color: SERIES[1] }]} stacked />
        </ChartCard>
        <ChartCard title="Average resolution duration by circle (hrs)" table={{ headers: ['Circle', 'Avg resolution (hrs)', 'Valid values'], rows: circles.map((c) => [c.name, c.avgRes === null ? '—' : Number(c.avgRes.toFixed(2)), c.resValid]) }} height={320}>
          <VBar data={top.map((c) => ({ label: c.name, v: c.avgRes === null ? null : Number(c.avgRes.toFixed(2)) }))} series={[{ key: 'v', label: 'Avg resolution (hrs)', color: SERIES[2] }]} />
        </ChartCard>
        <ChartCard title="Reopened & service-affecting incidents by circle" table={{ headers: ['Circle', 'Reopened', 'Service affecting'], rows: circles.map((c) => [c.name, c.reopened, c.serviceAffecting]) }} height={320}>
          <VBar data={top.map((c) => ({ ...c, label: c.name }))} series={[{ key: 'reopened', label: 'Reopened', color: SERIES[6] }, { key: 'serviceAffecting', label: 'Service affecting', color: SERIES[1] }]} />
        </ChartCard>
      </Grid>
      <Grid cols={3}>
        <TopFieldCard field="region" title="Region-wise distribution" />
        <TopFieldCard field="siteGroup" title="Site Group-wise incidents" />
        <TopFieldCard field="site" title="Top 10 impacted sites" excludeBlank />
      </Grid>
      <Card className="p-4">
        <h3 className="mb-2 text-sm font-semibold text-navy-900">Circle scorecard</h3>
        <DataTable
          rows={circles}
          columns={groupColumns({
            label: 'Circle',
            extra: [{ key: 'del', header: `> ${settings.resolutionThresholdHrs}h`, align: 'right', value: (r) => r.delayed }, { key: 'rp', header: 'Reopen %', align: 'right', value: (r) => r.reopenPct, render: (r) => pct(r.reopenPct) }],
          })}
          pageSize={15}
          onRowClick={(r) => openList(`Circle: ${r.name}`, filtered.filter((i) => (i.v.circle || '(Blank)') === r.name))}
        />
        <p className="mt-2 text-[11px] text-slate-500">Averages exclude blank and invalid duration values. SA % = SA / (SA + NSA).</p>
      </Card>
    </RequireData>
  );
}
