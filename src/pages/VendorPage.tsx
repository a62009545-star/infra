import { useMemo } from 'react';
import { byField, crossTab, groupStats, num, pct, recurring } from '../lib/analytics';
import { formatHours } from '../lib/parse';
import type { Incident } from '../lib/types';
import { useData } from '../store/DataContext';
import { ChartCard, colorFor, LineTrend, SERIES, VBar } from '../components/charts';
import { useDrill } from '../components/Drill';
import { groupColumns, Grid, RequireData, TopFieldCard } from '../components/shared';
import { Card, DataTable, Kpi, KpiGrid, Note, PageHeader, Section } from '../components/ui';

const HW_RE = /hardware|\bhw\b|card|board|module|sfp|power supply|psu|fan|chassis|port fail|faulty|replace/i;

export function isHardware(i: Incident) {
  return ['category', 'opCatTier1', 'opCatTier2', 'opCatTier3', 'resCatTier1', 'resCatTier2', 'resCatTier3', 'alarmCategory'].some((k) => HW_RE.test(i.v[k] ?? ''));
}

export default function VendorPage() {
  const { filtered, settings } = useData();
  const { openList } = useDrill();
  const vendors = useMemo(() => groupStats(filtered, byField('vendor'), settings.resolutionThresholdHrs), [filtered, settings.resolutionThresholdHrs]);
  const known = vendors.filter((v) => v.name !== '(Blank)');
  const hw = useMemo(() => filtered.filter(isHardware), [filtered]);
  const equipTrend = useMemo(() => crossTab(hw.length ? hw : filtered, 'month', byField('equipmentType'), 6), [hw, filtered]);
  const serialKey = (settings.fieldMap.hardwareSerial?.length ? 'hardwareSerial' : 'serialNumber') as string;
  const serials = useMemo(() => recurring(filtered, serialKey, 2), [filtered, serialKey]);
  const withVendorTicket = filtered.filter((i) => i.v.vendorTicket).length;

  return (
    <RequireData>
      <PageHeader title="Vendor & Hardware Analysis" subtitle="Vendor volumes, resolution performance and recurring hardware failures." />
      <KpiGrid>
        <Kpi tone="primary" label="Vendors" value={num(known.length)} sub={`${num(filtered.length - known.reduce((a, b) => a + b.count, 0))} incidents without vendor`} />
        <Kpi label="Top vendor" value={known[0]?.name ?? '—'} sub={known[0] ? `${num(known[0].count)} incidents (${pct(known[0].share)})` : ''} />
        <Kpi label="Vendor tickets raised" value={num(withVendorTicket)} sub={pct((withVendorTicket / (filtered.length || 1)) * 100)} />
        <Kpi label="Hardware-related" value={num(hw.length)} sub={pct((hw.length / (filtered.length || 1)) * 100)} onClick={() => openList('Hardware-related incidents', hw)} />
        <Kpi label="Recurring serials" value={num(serials.length)} sub="≥ 2 incidents on same serial" />
        <Kpi label="Card types" value={num(new Set(filtered.map((i) => i.v.cardType).filter(Boolean)).size)} />
      </KpiGrid>
      <Grid>
        <TopFieldCard field="vendor" title="Top 10 vendors by incident volume" excludeBlank />
        <TopFieldCard field="vendor" title="Vendor-wise average resolution duration" metric="avgRes" excludeBlank />
        <ChartCard title="Vendor SA / NSA mix" table={{ headers: ['Vendor', 'SA', 'NSA'], rows: known.map((v) => [v.name, v.sa, v.nsa]) }}>
          <VBar data={known.slice(0, 10).map((v) => ({ ...v, label: v.name }))} series={[{ key: 'sa', label: 'SA', color: SERIES[0] }, { key: 'nsa', label: 'NSA', color: SERIES[1] }]} stacked />
        </ChartCard>
        <ChartCard title="Equipment-wise failure trend" subtitle={hw.length ? 'Hardware-related incidents · top 6 equipment types' : 'All incidents · top 6 equipment types'} table={{ headers: ['Month', ...equipTrend.columns], rows: equipTrend.data.map((r) => [r.label as string, ...equipTrend.columns.map((c) => r[c] as number)]) }}>
          <LineTrend data={equipTrend.data} series={equipTrend.columns.map((c, i) => ({ key: c, color: colorFor(c, i) }))} />
        </ChartCard>
      </Grid>
      <Section title="Hardware">
        <Grid cols={3}>
          <TopFieldCard field="equipmentType" title="Hardware incidents by equipment" incidents={hw} />
          <TopFieldCard field="cardType" title="Hardware incidents by card type" incidents={hw} excludeBlank />
          <TopFieldCard field="nodeName" title="Hardware incidents by node" incidents={hw} excludeBlank />
        </Grid>
        <Note>Hardware-related = Category, Operational or Resolution category tiers, or Alarm Category mention hardware, card, board, module, SFP, PSU, fan, chassis or replacement.</Note>
      </Section>
      <Section title="Vendor performance comparison">
        <Card className="p-4">
          <DataTable
            rows={vendors}
            pageSize={15}
            columns={groupColumns({
              label: 'Vendor',
              compact: true,
              extra: [
                { key: 'sa', header: 'SA', align: 'right', value: (r) => r.sa },
                { key: 'closed', header: 'Closed', align: 'right', value: (r) => r.closed },
                { key: 'avgRes', header: 'Avg Resolution', align: 'right', value: (r) => r.avgRes, render: (r) => formatHours(r.avgRes) },
                { key: 'maxRes', header: 'Max Resolution', align: 'right', value: (r) => r.maxRes, render: (r) => formatHours(r.maxRes) },
                { key: 'del', header: `> ${settings.resolutionThresholdHrs}h`, align: 'right', value: (r) => r.delayed },
                { key: 'delp', header: 'Delayed %', align: 'right', value: (r) => (r.resValid ? r.delayed / r.resValid : null), render: (r) => (r.resValid ? pct((r.delayed / r.resValid) * 100) : '—') },
                { key: 'reo', header: 'Reopen %', align: 'right', value: (r) => r.reopenPct, render: (r) => pct(r.reopenPct) },
              ],
            })}
            onRowClick={(r) => openList(`Vendor: ${r.name}`, filtered.filter((i) => (i.v.vendor || '(Blank)') === r.name))}
          />
        </Card>
      </Section>
      <Section title="Serial-number-wise recurring incidents">
        <Card className="p-4">
          <DataTable
            rows={serials}
            pageSize={10}
            columns={[
              { key: 'name', header: 'Serial Number', value: (r) => r.name, render: (r) => <b className="text-navy-900">{r.name}</b> },
              { key: 'count', header: 'Incidents', align: 'right', value: (r) => r.count },
              { key: 'eq', header: 'Equipment / Node', render: (r) => { const i = filtered.find((x) => x.v[serialKey] === r.name); return i ? `${i.v.equipmentType || '—'} / ${i.v.nodeName || '—'}` : ''; } },
              { key: 'avg', header: 'Avg Resolution', align: 'right', value: (r) => r.avgRes, render: (r) => formatHours(r.avgRes) },
            ]}
            initialSort={{ key: 'count', dir: 'desc' }}
            onRowClick={(r) => openList(`Serial: ${r.name}`, filtered.filter((i) => i.v[serialKey] === r.name))}
          />
          {!settings.fieldMap.hardwareSerial && !settings.fieldMap.serialNumber && <Note>No Serial Number / Hardware Serial Number column is mapped.</Note>}
        </Card>
      </Section>
    </RequireData>
  );
}
