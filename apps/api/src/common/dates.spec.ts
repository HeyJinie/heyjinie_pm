import { addCalendarDays, calendarDateInZone, countWorkingDays, minutesBetween } from './dates';

describe('calendarDateInZone', () => {
  it('returns the Karachi calendar date for a UTC evening instant', () => {
    expect(calendarDateInZone('Asia/Karachi', new Date('2026-12-23T20:30:00.000Z'))).toBe(
      '2026-12-24',
    );
  });
});

describe('addCalendarDays', () => {
  it('adds days without leaving the date-only form', () => {
    expect(addCalendarDays('2026-12-23', 7)).toBe('2026-12-30');
  });
});

describe('countWorkingDays', () => {
  it('counts Monday to Friday in a two-week sprint', () => {
    expect(countWorkingDays('2026-12-21', '2027-01-01', [1, 2, 3, 4, 5])).toBe(10);
  });
});

describe('minutesBetween', () => {
  it('converts a standard workday into integer minutes', () => {
    expect(minutesBetween('09:00', '18:00')).toBe(540);
  });
});
