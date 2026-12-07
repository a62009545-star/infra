import type { FieldMap } from './fields';
import type { DateOrder, DurationUnit } from './parse';

export type CellValue = string | number | boolean | null;

export interface ColumnIssue {
  column: string;
  invalidCount: number;
  samples: string[];
}

export interface ValidationReport {
  sheets: { name: string; rows: number; headerRow: number }[];
  missingColumns: string[]; // canonical labels of standard fields that could not be resolved
  blankHeaders: string[];
  duplicateHeaders: string[]; // generated distinguished names e.g. "Date (2)"
  emptyColumns: string[];
  invalidDates: ColumnIssue[];
  invalidDurations: ColumnIssue[];
  blankIncidentNumbers: number;
  duplicatesWithinFile: number;
  duplicatesExisting: number;
}

export interface UploadMeta {
  id: string;
  fileName: string;
  fileSize: number;
  uploadedAt: string; // ISO
  rowCount: number;
  columns: string[];
  dateColumns: string[];
  validation: ValidationReport;
  storagePath?: string | null;
}

export interface RawRecord {
  uploadId: string;
  sheet: string;
  row: number; // 1-based excel row
  data: Record<string, CellValue>;
}

export type StatusClass = 'Open' | 'Closed' | 'Pending' | 'Unknown';
export type ValueState = 'ok' | 'blank' | 'invalid';

export interface Incident {
  id: string;
  uploadId: string;
  sourceFile: string;
  uploadedAt: string;
  sheet: string;
  row: number;
  data: Record<string, CellValue>;
  /** trimmed string values for each mapped canonical field ('' if blank) */
  v: Record<string, string>;
  key: string | null;
  date: number | null;
  dateState: ValueState;
  month: string | null; // YYYY-MM
  quarter: string | null; // YYYY-Qn
  year: number | null;
  resHrs: number | null;
  resState: ValueState;
  upHrs: number | null;
  upState: ValueState;
  holdHrs: number | null;
  reopen: number | null;
  impact: 'SA' | 'NSA' | null;
  serviceAffecting: boolean | null;
  statusClass: StatusClass;
  downLinks: number | null;
}

export type CellFormat = 'general' | 'number' | 'integer' | 'percent' | 'date' | 'datetime' | 'hours' | 'text';

export interface CalcColumn {
  id: string;
  name: string;
  formula: string;
  format: CellFormat;
}
export interface SavedFormula {
  id: string;
  label: string;
  formula: string;
  format: CellFormat;
}
export type PivotAgg = 'count' | 'distinct' | 'sum' | 'average' | 'min' | 'max';
export interface PivotConfig {
  id: string;
  name: string;
  rows: string[];
  column: string | null;
  values: { column: string; agg: PivotAgg }[];
  showAs: 'value' | 'pctTotal' | 'pctRow';
}
export interface WorkbenchSettings {
  calcColumns: CalcColumn[];
  formulas: SavedFormula[];
  pivots: PivotConfig[];
}

export interface Settings {
  fieldMap: FieldMap;
  primaryDateField: string; // canonical key or a raw column name (prefixed with "col:")
  dateOrder: DateOrder;
  durationUnit: DurationUnit;
  uptimeMode: 'auto' | 'duration' | 'timestamp';
  uptimeStartField: string; // canonical key used as start when Up Time is a timestamp
  resolutionThresholdHrs: number;
  criticalThresholdHrs: number;
  uniqueKeys: string[]; // canonical keys composing the de-duplication key
  dedupStrategy: 'latest' | 'first';
  closedStatuses: string[];
  pendingStatuses: string[];
  workbench: WorkbenchSettings;
}

export const DEFAULT_SETTINGS: Settings = {
  fieldMap: {},
  primaryDateField: 'actualIncidentTime',
  dateOrder: 'DMY',
  durationUnit: 'minutes',
  uptimeMode: 'auto',
  uptimeStartField: 'actualIncidentTime',
  resolutionThresholdHrs: 4,
  criticalThresholdHrs: 24,
  uniqueKeys: ['incidentNumber'],
  dedupStrategy: 'latest',
  closedStatuses: ['closed', 'resolved', 'cancelled', 'canceled', 'completed'],
  pendingStatuses: ['pending', 'on hold', 'hold', 'waiting'],
  workbench: {
    calcColumns: [],
    formulas: [
      { id: 'f1', label: 'Total incidents', formula: '=COUNTA([Incident Number])', format: 'integer' },
      { id: 'f2', label: 'SA incidents', formula: '=COUNTIF([Impact (SA/NSA)],"SA")', format: 'integer' },
      { id: 'f3', label: 'SA share', formula: '=COUNTIF([Impact (SA/NSA)],"SA")/COUNTA([Impact (SA/NSA)])', format: 'percent' },
      { id: 'f4', label: 'Average resolution (hrs)', formula: '=AVERAGE([Resolution Hours])', format: 'number' },
      { id: 'f5', label: 'Resolutions over 24h', formula: '=COUNTIF([Resolution Hours],">24")', format: 'integer' },
      { id: 'f6', label: 'Distinct sites impacted', formula: '=COUNTUNIQUE([Site])', format: 'integer' },
    ],
    pivots: [],
  },
};
