import { describe, expect, it } from 'vitest';
import { formatDateTime, parseDate, parseDuration } from './parse';

describe('parseDate', () => {
  it('parses ISO and DMY/MDY strings', () => {
    expect(formatDateTime(parseDate('2025-03-01 10:20:30'))).toBe('2025-03-01 10:20:30');
    expect(formatDateTime(parseDate('01-03-2025 10:20', 'DMY'))).toBe('2025-03-01 10:20:00');
    expect(formatDateTime(parseDate('01/03/2025 10:20 PM', 'MDY'))).toBe('2025-01-03 22:20:00');
    expect(formatDateTime(parseDate('25/03/2025', 'MDY'))).toBe('2025-03-25 00:00:00');
    expect(formatDateTime(parseDate('01-Mar-2025 09:05:00'))).toBe('2025-03-01 09:05:00');
    expect(formatDateTime(parseDate('Mar 5, 2025'))).toBe('2025-03-05 00:00:00');
  });
  it('parses Excel serials', () => {
    expect(formatDateTime(parseDate(45717.5))).toBe('2025-03-01 12:00:00');
  });
  it('rejects invalid values', () => {
    expect(parseDate('31-02-2025')).toBeNull();
    expect(parseDate('abc')).toBeNull();
    expect(parseDate('')).toBeNull();
    expect(parseDate(12)).toBeNull();
  });
});

describe('parseDuration', () => {
  it('parses clock formats to hours', () => {
    expect(parseDuration('02:30:00')).toBeCloseTo(2.5);
    expect(parseDuration('26:15')).toBeCloseTo(26.25);
    expect(parseDuration('1:02:00:00')).toBeCloseTo(26);
    expect(parseDuration('2 days 03:00:00')).toBeCloseTo(51);
  });
  it('parses token and numeric formats', () => {
    expect(parseDuration('1d 2h 30m')).toBeCloseTo(26.5);
    expect(parseDuration('45 mins')).toBeCloseTo(0.75);
    expect(parseDuration(90, 'minutes')).toBeCloseTo(1.5);
    expect(parseDuration('7200', 'seconds')).toBeCloseTo(2);
  });
  it('rejects blanks, negatives and garbage', () => {
    expect(parseDuration('')).toBeNull();
    expect(parseDuration('-5')).toBeNull();
    expect(parseDuration('pending')).toBeNull();
  });
});
