// Canonical (semantic) fields used by analytics. Each canonical field is resolved
// against the uploaded columns through a configurable alias list, so files whose
// headers differ can still be analysed. All original columns are always preserved.

export interface CanonicalField {
  key: string;
  label: string;
  aliases: string[];
  kind?: 'date' | 'duration' | 'number' | 'text';
  /** Part of the "standard structure" used for missing-column validation. */
  standard?: boolean;
}

export const CANONICAL_FIELDS: CanonicalField[] = [
  { key: 'incidentNumber', label: 'Incident Number', aliases: ['Incident Number', 'Incident ID', 'Incident No', 'Incident', 'TT Number', 'Ticket Number', 'Ticket ID'], standard: true },
  { key: 'domain', label: 'Domain', aliases: ['Domain'], standard: true },
  { key: 'domainGroup', label: 'Domain Group', aliases: ['Domain Group'] },
  { key: 'internalExternal', label: 'Internal/External', aliases: ['Internal/External', 'Internal External', 'Internal_External'], standard: true },
  { key: 'incidentImpact', label: 'Incident Impact (SA/NSA)', aliases: ['Incident Impact', 'Impact', 'SA/NSA'], standard: true },
  { key: 'incidentImpactCC', label: 'Incident Impact CC', aliases: ['Incident Impact CC'] },
  { key: 'date', label: 'Date', aliases: ['Date'], kind: 'date' },
  { key: 'actualIncidentTime', label: 'Actual Incident Time', aliases: ['Actual Incident Time', 'Incident Start Time', 'Outage Start Time'], kind: 'date', standard: true },
  { key: 'submitDate', label: 'Submit Date', aliases: ['Submit Date', 'Submitted Date'], kind: 'date', standard: true },
  { key: 'reportedDate', label: 'Reported Date', aliases: ['Reported Date', 'Reported On'], kind: 'date' },
  { key: 'upTime', label: 'Up Time', aliases: ['Up Time', 'Uptime', 'UpTime', 'Service Restoration Time'], kind: 'duration', standard: true },
  { key: 'resolutionDuration', label: 'Resolution Duration', aliases: ['Resolution Duration', 'Resolution Time', 'MTTR', 'Duration'], kind: 'duration', standard: true },
  { key: 'resCatTier1', label: 'Resolution Category Tier 1', aliases: ['Resolution Category Tier 1', 'Resolution Category', 'Resolution Categorization Tier 1'] },
  { key: 'resCatTier2', label: 'Resolution Category Tier 2', aliases: ['Resolution Category Tier 2', 'Resolution Categorization Tier 2'] },
  { key: 'resCatTier3', label: 'Resolution Category Tier 3', aliases: ['Resolution Category Tier 3', 'Resolution Categorization Tier 3'] },
  { key: 'site', label: 'Site', aliases: ['Site', 'Site Name', 'Site ID'], standard: true },
  { key: 'siteGroup', label: 'Site Group', aliases: ['Site Group'] },
  { key: 'circle', label: 'Circle', aliases: ['Circle', 'Circle Name'], standard: true },
  { key: 'region', label: 'Region', aliases: ['Region', 'Zone'], standard: true },
  { key: 'category', label: 'Category', aliases: ['Category', 'Incident Category'], standard: true },
  { key: 'opCatTier1', label: 'Operational Categorization Tier 1', aliases: ['Operational Categorization Tier 1', 'Operational Category Tier 1', 'Operational Categorization'] },
  { key: 'opCatTier2', label: 'Operational Categorization Tier 2', aliases: ['Operational Categorization Tier 2', 'Operational Category Tier 2'] },
  { key: 'opCatTier3', label: 'Operational Categorization Tier 3', aliases: ['Operational Categorization Tier 3', 'Operational Category Tier 3'] },
  { key: 'reopenCount', label: 'Incident Reopen Count', aliases: ['Incident Reopen Count', 'Reopen Count', 'Reopened Count'], kind: 'number', standard: true },
  { key: 'reopenedBy', label: 'Reopened By User', aliases: ['Reopened By User', 'Reopened By'] },
  { key: 'vendor', label: 'Vendor', aliases: ['Vendor', 'Vendor Name', 'OEM'], standard: true },
  { key: 'vendorTicket', label: 'Vendor Ticket Number', aliases: ['Vendor Ticket Number', 'Vendor Ticket No', 'Vendor TT'] },
  { key: 'equipmentType', label: 'Equipment Type', aliases: ['Equipment Type', 'Equipment'], standard: true },
  { key: 'nodeName', label: 'Node Name', aliases: ['Node Name', 'Node', 'NE Name'], standard: true },
  { key: 'nodeAlias', label: 'Node Alias', aliases: ['Node Alias'] },
  { key: 'alarmName', label: 'Alarm Name', aliases: ['Alarm Name', 'Alarm'], standard: true },
  { key: 'alarmCategory', label: 'Alarm Category', aliases: ['Alarm Category'] },
  { key: 'alarmTagging', label: 'Alarm Tagging', aliases: ['Alarm Tagging'] },
  { key: 'cardType', label: 'Card Type', aliases: ['Card Type', 'Card'] },
  { key: 'hardwareSerial', label: 'Hardware Serial Number', aliases: ['Hardware Serial Number', 'HW Serial Number'] },
  { key: 'serialNumber', label: 'Serial Number', aliases: ['Serial Number', 'Serial No'] },
  { key: 'actionTaken', label: 'Action Taken To Resolve', aliases: ['Action Taken To Resolve', 'Action Taken'] },
  { key: 'ttAllocation', label: 'TT Allocation', aliases: ['TT Allocation'] },
  { key: 'ttAllocationTime', label: 'TT Allocation Time', aliases: ['TT Allocation Time'], kind: 'date' },
  { key: 'reportedSource', label: 'Reported Source', aliases: ['Reported Source', 'Source'] },
  { key: 'status', label: 'Status', aliases: ['Status', 'Incident Status', 'TT Status'], standard: true },
  { key: 'statusReason', label: 'Status Reason', aliases: ['Status Reason'] },
  { key: 'resolution', label: 'Resolution', aliases: ['Resolution'] },
  { key: 'resolvedBy', label: 'Resolved By', aliases: ['Resolved By'] },
  { key: 'assignedGroup', label: 'Assigned Group', aliases: ['Assigned Group', 'Assignee Group'] },
  { key: 'supportCompany', label: 'Support Company', aliases: ['Support Company'] },
  { key: 'supportOrg', label: 'Support Organization', aliases: ['Support Organization', 'Support Organisation'] },
  { key: 'serviceAffecting', label: 'Service Affecting', aliases: ['Service Affecting', 'Service Affected'], standard: true },
  { key: 'nocClosure', label: 'NOC Closure', aliases: ['NOC Closure'] },
  { key: 'nocRfo', label: 'NOC RFO', aliases: ['NOC RFO', 'RFO'] },
  { key: 'autoRfo', label: 'AUTO RFO', aliases: ['AUTO RFO', 'Auto RFO'] },
  { key: 'autoRfoNoc', label: 'AUTO_RFO_NOC', aliases: ['AUTO_RFO_NOC', 'Auto RFO NOC'] },
  { key: 'technology', label: 'Technology', aliases: ['Technology', 'Tech', 'Technology Type'] },
  { key: 'technologyDown', label: 'Technology Down', aliases: ['Technology Down'] },
  { key: 'rfmsLinkDown', label: 'RFMS Link Down', aliases: ['RFMS Link Down'] },
  { key: 'darkFiberLinkDown', label: 'Dark Fiber Link Down', aliases: ['Dark Fiber Link Down', 'Dark Fibre Link Down'] },
  { key: 'impactRemark', label: 'Impact Remark', aliases: ['Impact Remark', 'Impact Remarks'] },
  { key: 'lastEtrTime', label: 'Last ETR Time', aliases: ['Last ETR Time', 'ETR'], kind: 'date' },
  { key: 'nmtLocation1', label: 'NMT Location 1', aliases: ['NMT Location 1', 'NMT Location1'] },
  { key: 'nmtLocation2', label: 'NMT Location 2', aliases: ['NMT Location 2', 'NMT Location2'] },
  { key: 'aggCoreLink', label: 'AGG-Core Link', aliases: ['AGG-Core Link', 'AGG Core Link'] },
  { key: 'emsName', label: 'EMS Name', aliases: ['EMS Name', 'EMS'] },
  { key: 'crqNumber', label: 'CRQ Number', aliases: ['CRQ Number', 'CRQ'] },
  { key: 'srNumber', label: 'SR Number', aliases: ['SR Number', 'SR'] },
  { key: 'downLinkCount', label: 'Down Link Count', aliases: ['Down Link Count', 'Down Links'], kind: 'number' },
  { key: 'urgency', label: 'Urgency', aliases: ['Urgency'] },
  { key: 'reasonForDelay', label: 'Reason For Delay', aliases: ['Reason For Delay', 'Delay Reason'] },
  { key: 'threat', label: 'Threat', aliases: ['Threat'] },
  { key: 'infraCondition', label: 'Infra Condition', aliases: ['Infra Condition'] },
  { key: 'iruDocketStatus', label: 'IRU Docket Status', aliases: ['IRU Docket Status'] },
  { key: 'darkFiber1', label: 'Dark Fiber Details 1', aliases: ['Dark Fiber 1', 'Dark Fiber Details 1', 'Dark Fiber Detail 1'] },
  { key: 'darkFiber2', label: 'Dark Fiber Details 2', aliases: ['Dark Fiber 2', 'Dark Fiber Details 2', 'Dark Fiber Detail 2'] },
  { key: 'darkFiber3', label: 'Dark Fiber Details 3', aliases: ['Dark Fiber 3', 'Dark Fiber Details 3', 'Dark Fiber Detail 3'] },
  { key: 'darkFiber4', label: 'Dark Fiber Details 4', aliases: ['Dark Fiber 4', 'Dark Fiber Details 4', 'Dark Fiber Detail 4'] },
  { key: 'ticketingType', label: 'Ticketing Type', aliases: ['Ticketing Type'] },
  { key: 'holdoverDuration', label: 'Holdover Duration', aliases: ['Holdover Duration', 'Hold Duration'], kind: 'duration' },
  { key: 'autoManual', label: 'Auto/Manual', aliases: ['Auto/Manual', 'Auto Manual', 'Auto_Manual'], standard: true },
  { key: 'analysisTT', label: 'Analysis TT', aliases: ['Analysis TT'] },
  { key: 'remarks', label: 'Remarks', aliases: ['Remarks', 'Remark'] },
];

export const FIELD_BY_KEY: Record<string, CanonicalField> = Object.fromEntries(
  CANONICAL_FIELDS.map((f) => [f.key, f]),
);

export function normalizeHeader(h: string): string {
  return String(h ?? '')
    .toLowerCase()
    .replace(/\(\d+\)\s*$/, '') // drop our duplicate suffix " (2)"
    .replace(/[^a-z0-9]+/g, '');
}

export type FieldMap = Record<string, string[]>;

/** Auto-detect canonical → source column(s) for a list of headers. */
export function autoDetectMapping(headers: string[], existing: FieldMap = {}): FieldMap {
  const map: FieldMap = {};
  const normalized = headers.map((h) => ({ h, n: normalizeHeader(h) }));
  for (const f of CANONICAL_FIELDS) {
    const current = existing[f.key] ?? [];
    const found: string[] = [...current];
    for (const alias of f.aliases) {
      const na = normalizeHeader(alias);
      // Exact header first (the un-suffixed variant), duplicates keep their suffix and are NOT auto-merged.
      const hit = normalized.find((x) => x.n === na && !/\(\d+\)\s*$/.test(x.h));
      if (hit && !found.includes(hit.h)) found.push(hit.h);
      if (found.length) break;
    }
    if (found.length) map[f.key] = found;
  }
  return map;
}
