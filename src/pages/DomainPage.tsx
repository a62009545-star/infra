import { useMemo, useState } from 'react';
import { byField, crossTab } from '../lib/analytics';
import { FIELD_BY_KEY } from '../lib/fields';
import { useData } from '../store/DataContext';
import { ChartCard, colorFor, LineTrend } from '../components/charts';
import { GroupTableCard, Grid, RequireData, TopFieldCard } from '../components/shared';
import { PageHeader, Section, Select } from '../components/ui';

const DIMS = ['domain', 'domainGroup', 'technology', 'equipmentType', 'category', 'opCatTier1', 'opCatTier2', 'opCatTier3', 'alarmCategory', 'alarmName', 'nodeName', 'emsName'];

export default function DomainPage() {
  const { filtered } = useData();
  const [dim, setDim] = useState('domain');
  const techTrend = useMemo(() => crossTab(filtered, 'month', byField('technology'), 6), [filtered]);
  const domainTrend = useMemo(() => crossTab(filtered, 'month', byField('domain'), 6), [filtered]);

  return (
    <RequireData>
      <PageHeader title="Domain & Technology Analysis" subtitle="Click any bar or row to drill into the underlying incidents." />
      <Grid cols={3}>
        <TopFieldCard field="domain" title="Incidents by domain" />
        <TopFieldCard field="domainGroup" title="Incidents by domain group" />
        <TopFieldCard field="technology" title="Technology-wise incidents" />
        <TopFieldCard field="equipmentType" title="Equipment-wise incidents" />
        <TopFieldCard field="category" title="Incidents by category" />
        <TopFieldCard field="alarmCategory" title="Alarm category distribution" />
      </Grid>
      <Section title="Operational categorization">
        <Grid cols={3}>
          <TopFieldCard field="opCatTier1" title="Operational Cat. Tier 1" />
          <TopFieldCard field="opCatTier2" title="Operational Cat. Tier 2" />
          <TopFieldCard field="opCatTier3" title="Operational Cat. Tier 3" />
        </Grid>
      </Section>
      <Section title="Alarms, nodes and EMS">
        <Grid cols={3}>
          <TopFieldCard field="alarmName" title="Top 10 recurring alarms" excludeBlank />
          <TopFieldCard field="nodeName" title="Top 10 impacted nodes" excludeBlank />
          <TopFieldCard field="emsName" title="Incidents by EMS" />
        </Grid>
      </Section>
      <Section title="Trends">
        <Grid>
          <ChartCard title="Incident trend by technology" subtitle="Top 6 technologies" table={{ headers: ['Month', ...techTrend.columns], rows: techTrend.data.map((r) => [r.label as string, ...techTrend.columns.map((c) => r[c] as number)]) }}>
            <LineTrend data={techTrend.data} series={techTrend.columns.map((c, i) => ({ key: c, color: colorFor(c, i) }))} />
          </ChartCard>
          <ChartCard title="Incident trend by domain" subtitle="Top 6 domains" table={{ headers: ['Month', ...domainTrend.columns], rows: domainTrend.data.map((r) => [r.label as string, ...domainTrend.columns.map((c) => r[c] as number)]) }}>
            <LineTrend data={domainTrend.data} series={domainTrend.columns.map((c, i) => ({ key: c, color: colorFor(c, i) }))} />
          </ChartCard>
        </Grid>
      </Section>
      <Section title="Detailed breakdown">
        <div className="mb-3">
          <Select label="Dimension" value={dim} onChange={setDim} options={DIMS.map((d) => ({ value: d, label: FIELD_BY_KEY[d].label }))} />
        </div>
        <GroupTableCard field={dim} />
      </Section>
    </RequireData>
  );
}
