import { describe, expect, it } from 'vitest';
import { calendarDate, formatDate, formatDateTime, formatTime } from './datetime';

describe('formatDateTime', () => {
  it('renders in Asia/Karachi (UTC+5) with fixed text', () => {
    expect(formatDateTime('2026-12-23T09:05:00Z')).toBe('23 Dec 2026, 14:05');
  });

  it('crosses midnight correctly', () => {
    expect(formatDateTime('2026-12-31T20:30:00Z')).toBe('1 Jan 2027, 01:30');
  });

  it('uses a fallback for empty or invalid input', () => {
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime(null, 'Never')).toBe('Never');
    expect(formatDateTime('not a date')).toBe('—');
  });

  it('supports another timezone', () => {
    expect(formatDateTime('2026-12-23T09:05:00Z', '—', 'Europe/London')).toBe('23 Dec 2026, 09:05');
  });
});

describe('formatDate and formatTime', () => {
  it('format the date and time parts', () => {
    expect(formatDate('2026-03-05T00:00:00Z')).toBe('5 Mar 2026');
    expect(formatTime('2026-03-05T19:00:00Z')).toBe('00:00');
  });
});

describe('calendarDate', () => {
  // 02:00 in Karachi on 24 Dec is still 23 Dec in UTC.
  const earlyMorning = new Date('2026-12-23T21:00:00Z');

  it('uses the organization day, not the UTC day', () => {
    expect(earlyMorning.toISOString().slice(0, 10)).toBe('2026-12-23');
    expect(calendarDate(0, earlyMorning)).toBe('2026-12-24');
  });

  it('shifts by whole days across month and year ends', () => {
    expect(calendarDate(-6, earlyMorning)).toBe('2026-12-18');
    expect(calendarDate(8, earlyMorning)).toBe('2027-01-01');
  });
});
