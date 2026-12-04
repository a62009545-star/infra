import { describe, expect, it } from 'vitest';
import { aggregate, growth, periodSeries } from './analytics';
import { buildIncident, dedupe } from './process';
import { DEFAULT_SETTINGS, type RawRecord, type Settings, type UploadMeta } from './types';
import { autoDetectMapping } from './fields';

const headers = ['Incident Number', 'Status', 'Incident Impact', 'Actual Incident Time', 'Resolution Duration', 'Incident Reopen Count', 'Circle'];
const settings: Settings = { ...DEFAULT_SETTINGS, fieldMap: autoDetectMapping(headers), durationUnit: 'minutes' };
const meta = (id: string, at: string) => ({ id, fileName: id + '.xlsx', uploadedAt: at }) as UploadMeta;

function rec(uploadId: string, row: number, d: Record<string, string | number | null>): RawRecord {
  return { uploadId, sheet: 'Sheet1', row, data: d };
}

describe('incident processing', () => {
  const m1 = meta('a', '2025-01-01T00:00:00Z');
  const m2 = meta('b', '2025-02-01T00:00:00Z');
  const raw = [
    rec('a', 2, { 'Incident Number': 'INC1', Status: 'Closed', 'Incident Impact': 'SA', 'Actual Incident Time': '2025-01-05 10:00', 'Resolution Duration': 120, 'Incident Reopen Count': 0, Circle: 'MH' }),
    rec('a', 3, { 'Incident Number': 'INC2', Status: 'Assigned', 'Incident Impact': 'NSA', 'Actual Incident Time': '2025-01-06 10:00', 'Resolution Duration': '', 'Incident Reopen Count': null, Circle: 'MH' }),
    rec('b', 2, { 'Incident Number': 'inc1', Status: 'Closed', 'Incident Impact': 'SA', 'Actual Incident Time': '2025-01-05 10:00', 'Resolution Duration': 180, 'Incident Reopen Count': 2, Circle: 'MH' }),
    rec('b', 3, { 'Incident Number': 'INC3', Status: 'Pending', 'Incident Impact': 'SA', 'Actual Incident Time': '2025-03-01 10:00', 'Resolution Duration': 'bad', 'Incident Reopen Count': 1, Circle: 'DL' }),
  ];
  const metas: Record<string, UploadMeta> = { a: m1, b: m2 };
  const all = raw.map((r) => buildIncident(r, metas[r.uploadId], settings));
  const { unique, stats } = dedupe(all, 'latest');

  it('deduplicates across files keeping the latest snapshot', () => {
    expect(stats.totalRows).toBe(4);
    expect(stats.uniqueIncidents).toBe(3);
    expect(stats.duplicateRows).toBe(1);
    const inc1 = unique.find((u) => u.key === 'INC1')!;
    expect(inc1.uploadId).toBe('b');
    expect(inc1.resHrs).toBeCloseTo(3);
  });

  it('computes KPIs ignoring blank/invalid values', () => {
    const a = aggregate(unique);
    expect(a.count).toBe(3);
    expect(a.closed).toBe(1);
    expect(a.open).toBe(1);
    expect(a.pending).toBe(1);
    expect(a.sa).toBe(2);
    expect(a.saPct).toBeCloseTo(66.666, 2);
    expect(a.resValid).toBe(1);
    expect(a.resMissing).toBe(2);
    expect(a.avgRes).toBeCloseTo(3);
    expect(a.reopened).toBe(2);
    expect(a.reopenKnown).toBe(2); // blank reopen count is not zero
    expect(a.reopenPct).toBeCloseTo(66.666, 2);
  });

  it('builds continuous monthly series with guarded growth', () => {
    const s = periodSeries(unique, 'month');
    expect(s.map((x) => x.key)).toEqual(['2025-01', '2025-02', '2025-03']);
    expect(s.map((x) => x.count)).toEqual([2, 0, 1]);
    expect(s[1].growth).toBeCloseTo(-100);
    expect(s[2].growth).toBeNull(); // previous baseline zero
    expect(growth(5, 0)).toBeNull();
  });
});
