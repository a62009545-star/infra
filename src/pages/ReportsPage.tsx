import { FileDown, FileSpreadsheet, FileText } from 'lucide-react';
import { useMemo } from 'react';
import { aggregate, byField, groupStats, periodSeries, type GroupRow } from '../lib/analytics';
import { exportCsv, exportPdf, exportXlsx, hrs, incidentsToTable, stamp, type ReportTable } from '../lib/export';
import { fieldLabel } from '../lib/process';
import { formatDateTime } from '../lib/parse';
import type { Incident } from '../lib/types';
import { activeFilterCount, useData, type Filters } from '../store/DataContext';
import { rfoSource } from './RfoPage';
import { isHardware } from './VendorPage';
import { RequireData } from '../components/shared';
import { Badge, Button, Card, PageHeader } from '../components/ui';

const r1 = (n: number | null) => (n === null ? '' : Number(n.toFixed(1)));

function groupTable(title: string, label: string, rows: GroupRow[]): ReportTable {
  return {
    title,
    headers: [label, 'Incidents', 'Share %', 'Open', 'Closed', 'Pending', 'SA', 'NSA', 'SA %', 'Service Affecting', 'Reopened', 'Reopen %', 'Avg Resolution (hrs)', 'Resolution valid', 'Avg Uptime (hrs)'],
    rows: rows.map((r) => [r.name, r.count, r1(r.share), r.open, r.closed, r.pending, r.sa, r.nsa, r1(r.saPct), r.serviceAffecting, r.reopened, r1(r.reopenPct), hrs(r.avgRes), r.resValid, hrs(r.avgUp)]),
  };
}

function summaryTable(incs: Incident[], thr: number): ReportTable {
  const a = aggregate(incs, 'All', thr);
  return {
    title: 'Summary',
    headers: ['Metric', 'Value'],
    rows: [
      ['Total incidents', a.count],
      ['Open', a.open],
      ['Closed', a.closed],
      ['Pending', a.pending],
      ['SA', a.sa],
      ['NSA', a.nsa],
      ['SA % (of valid SA/NSA)', r1(a.saPct)],
      ['Service affecting', a.serviceAffecting],
      ['Reopened', a.reopened],
      ['Reopening % (of total)', r1(a.reopenPct)],
      ['Average reopen count', a.avgReopen === null ? '' : Number(a.avgReopen.toFixed(2))],
      ['Average resolution (hrs)', hrs(a.avgRes)],
      ['Resolution values valid / blank-invalid', `${a.resValid} / ${a.resMissing}`],
      ['Average uptime (hrs)', hrs(a.avgUp)],
      [`Resolution > ${thr}h`, a.delayed],
      ['Auto / Manual', `${a.autoCount} / ${a.manualCount}`],
    ],
  };
}

function periodTable(title: string, incs: Incident[], p: 'month' | 'quarter' | 'year'): ReportTable {
  const s = periodSeries(incs, p);
  return {
    title,
    headers: ['Period', 'Incidents', 'Growth %', 'Open', 'Closed', 'SA', 'NSA', 'SA %', 'Reopened', 'Avg Resolution (hrs)', 'Avg Uptime (hrs)'],
    rows: s.map((r) => [r.label, r.count, r.growth === null ? 'n/a' : r1(r.growth), r.open, r.closed, r.sa, r.nsa, r1(r.saPct), r.reopened, hrs(r.avgRes), hrs(r.avgUp)]),
  };
}

function incidentList(title: string, incs: Incident[], extra: [string, (i: Incident) => string | number | null][] = []): ReportTable {
  return {
    title,
    headers: ['Incident Number', 'Date', 'Circle', 'Domain', 'Site', 'Node', 'Impact', 'Status', 'Resolution (hrs)', 'Reopen Count', ...extra.map((e) => e[0])],
    rows: incs.map((i) => [i.v.incidentNumber ?? '', formatDateTime(i.date), i.v.circle ?? '', i.v.domain ?? '', i.v.site ?? '', i.v.nodeName ?? '', i.impact ?? '', i.v.status ?? '', hrs(i.resHrs), i.reopen ?? '', ...extra.map((e) => e[1](i))]),
  };
}

interface ReportDef {
  id: string;
  title: string;
  description: string;
  build: () => ReportTable[];
}

export default function ReportsPage() {
  const { filtered, settings, filters, uploads, stats } = useData();
  const thr = settings.resolutionThresholdHrs;
  const allCols = useMemo(() => Array.from(new Set(uploads.flatMap((u) => u.columns))), [uploads]);

  const reports: ReportDef[] = [
    { id: 'monthly', title: 'Monthly Network Incident Report', description: 'Month-wise volumes, growth, SA/NSA, resolution and uptime, plus circle and domain per month.', build: () => [summaryTable(filtered, thr), periodTable('Monthly', filtered, 'month'), periodTable('Quarterly', filtered, 'quarter'), periodTable('Yearly', filtered, 'year')] },
    { id: 'circle', title: 'Circle-wise Incident Report', description: 'Region, circle, site and site-group breakdowns.', build: () => [groupTable('Circle', 'Circle', groupStats(filtered, byField('circle'), thr)), groupTable('Region', 'Region', groupStats(filtered, byField('region'), thr)), groupTable('Site (top 500)', 'Site', groupStats(filtered, byField('site'), thr).slice(0, 500)), groupTable('Site Group', 'Site Group', groupStats(filtered, byField('siteGroup'), thr))] },
    { id: 'domain', title: 'Domain-wise Incident Report', description: 'Domain, domain group, technology, equipment and category breakdowns.', build: () => ['domain', 'domainGroup', 'technology', 'equipmentType', 'category'].map((k) => groupTable(fieldLabel(k), fieldLabel(k), groupStats(filtered, byField(k), thr))) },
    { id: 'sansa', title: 'SA/NSA Report', description: 'Service impact by month, circle and domain, with the SA incident list.', build: () => [summaryTable(filtered, thr), periodTable('SA-NSA by month', filtered, 'month'), groupTable('SA-NSA by circle', 'Circle', groupStats(filtered, byField('circle'))), groupTable('SA-NSA by domain', 'Domain', groupStats(filtered, byField('domain'))), incidentList('SA incidents', filtered.filter((i) => i.impact === 'SA'))] },
    { id: 'resolution', title: 'Resolution Performance Report', description: `Resolution by circle/domain/category and incidents above ${thr}h.`, build: () => [summaryTable(filtered, thr), groupTable('By circle', 'Circle', groupStats(filtered, byField('circle'), thr)), groupTable('By domain', 'Domain', groupStats(filtered, byField('domain'), thr)), groupTable('Resolution Cat T1', 'Resolution Category Tier 1', groupStats(filtered, byField('resCatTier1'), thr)), incidentList(`Resolution over ${thr}h`, filtered.filter((i) => i.resHrs !== null && i.resHrs > thr).sort((a, b) => b.resHrs! - a.resHrs!), [['Reason For Delay', (i) => i.v.reasonForDelay ?? '']])] },
    { id: 'reopen', title: 'Reopened Incident Report', description: 'Reopening rate by circle, domain and category with the reopened incident list.', build: () => { const re = filtered.filter((i) => i.reopen !== null && i.reopen > 0).sort((a, b) => b.reopen! - a.reopen!); return [summaryTable(filtered, thr), groupTable('By circle', 'Circle', groupStats(filtered, byField('circle'))), groupTable('By domain', 'Domain', groupStats(filtered, byField('domain'))), groupTable('By category', 'Category', groupStats(filtered, byField('category'))), incidentList('Reopened incidents', re, [['Reopened By', (i) => i.v.reopenedBy ?? '']])]; } },
    { id: 'vendor', title: 'Vendor Performance Report', description: 'Vendor volumes and resolution, hardware incidents by equipment.', build: () => [groupTable('Vendors', 'Vendor', groupStats(filtered, byField('vendor'), thr)), groupTable('Equipment (hardware)', 'Equipment Type', groupStats(filtered.filter(isHardware), byField('equipmentType'), thr)), groupTable('Card type', 'Card Type', groupStats(filtered, byField('cardType'), thr))] },
    { id: 'rfo', title: 'RFO Analysis Report', description: 'NOC/Auto RFO distribution, availability and circle comparison.', build: () => [groupTable('RFO source', 'RFO source', groupStats(filtered, rfoSource)), groupTable('NOC RFO', 'NOC RFO', groupStats(filtered, byField('nocRfo'))), groupTable('AUTO RFO', 'AUTO RFO', groupStats(filtered, byField('autoRfo'))), { title: 'RFO by circle', headers: ['Circle', 'Total', 'Auto RFO', 'Manual RFO', 'Missing'], rows: groupStats(filtered, byField('circle')).map((c) => { const arr = filtered.filter((i) => (i.v.circle || '(Blank)') === c.name); return [c.name, c.count, arr.filter((i) => rfoSource(i) === 'Auto RFO').length, arr.filter((i) => rfoSource(i) === 'Manual (NOC) RFO').length, arr.filter((i) => rfoSource(i) === 'Missing').length]; }) }] },
    { id: 'dataset', title: 'Complete Consolidated Dataset', description: 'Every uploaded column for all (filtered) de-duplicated incidents, with source file and standardized values.', build: () => [incidentsToTable(filtered, allCols, 'Consolidated dataset')] },
  ];

  const meta = (title: string): string[][] => [
    ['Report', title],
    ['Generated', new Date().toLocaleString()],
    ['Incidents in report', filtered.length.toLocaleString()],
    ['Master dataset', `${stats.uniqueIncidents.toLocaleString()} unique incidents from ${stats.totalRows.toLocaleString()} rows in ${uploads.length} file(s)`],
    ['Analysis date field', fieldLabel(settings.primaryDateField)],
    ['Filters', describeFilters(filters)],
  ];

  const run = (r: ReportDef, fmt: 'xlsx' | 'csv' | 'pdf') => {
    const tables = r.build();
    const name = `${r.id}-report-${stamp()}`;
    if (fmt === 'xlsx') exportXlsx(name, tables, meta(r.title));
    else if (fmt === 'csv') exportCsv(name, tables);
    else exportPdf(r.title, name, r.id === 'dataset' ? [compactDataset(tables[0])] : tables, meta(r.title));
  };

  return (
    <RequireData>
      <PageHeader title="Reports & Export" subtitle="All reports are generated from the currently filtered, de-duplicated dataset." actions={activeFilterCount(filters) ? <Badge tone="blue">{activeFilterCount(filters)} filter(s) applied · {filtered.length.toLocaleString()} incidents</Badge> : <Badge>No filters · {filtered.length.toLocaleString()} incidents</Badge>} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {reports.map((r) => (
          <Card key={r.id} className="flex flex-col p-4">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-accent-100 p-2 text-navy-800"><FileText size={18} /></div>
              <div>
                <h3 className="text-sm font-semibold text-navy-900">{r.title}</h3>
                <p className="mt-1 text-xs text-slate-500">{r.description}</p>
              </div>
            </div>
            <div className="mt-4 flex gap-2 pt-1">
              <Button size="sm" variant="primary" onClick={() => run(r, 'xlsx')}><FileSpreadsheet size={13} /> Excel</Button>
              <Button size="sm" onClick={() => run(r, 'csv')}><FileDown size={13} /> CSV</Button>
              <Button size="sm" onClick={() => run(r, 'pdf')}><FileText size={13} /> PDF</Button>
            </div>
          </Card>
        ))}
      </div>
    </RequireData>
  );
}

function describeFilters(f: Filters): string {
  const parts: string[] = [];
  if (f.dateFrom || f.dateTo) parts.push(`Date ${f.dateFrom || '…'} to ${f.dateTo || '…'}`);
  if (f.years.length) parts.push(`Year: ${f.years.join(', ')}`);
  if (f.months.length) parts.push(`Month: ${f.months.join(', ')}`);
  if (f.quarters.length) parts.push(`Quarter: ${f.quarters.join(', ')}`);
  for (const [k, v] of Object.entries(f.dims)) if (v.length) parts.push(`${fieldLabel(k)}: ${v.join(', ')}`);
  return parts.length ? parts.join(' | ') : 'None';
}

/** PDF can't hold 80 columns legibly: keep the key fields. */
function compactDataset(t: ReportTable): ReportTable {
  const want = ['Incident Number', 'Analysis Date', 'Circle', 'Domain', 'Site', 'Node Name', 'Incident Impact', 'Status', 'Resolution Duration (hrs, standardized)', 'Source File'];
  const idx = want.map((w) => t.headers.indexOf(w)).filter((i) => i >= 0);
  return { title: `${t.title} (key columns – full detail in Excel/CSV)`, headers: idx.map((i) => t.headers[i]), rows: t.rows.map((r) => idx.map((i) => r[i])) };
}
