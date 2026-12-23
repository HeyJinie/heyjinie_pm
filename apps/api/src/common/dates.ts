/** Calendar date YYYY-MM-DD in the given IANA timezone. */
export function calendarDateInZone(timeZone: string, at: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** Adds whole days to a YYYY-MM-DD value without shifting across timezones. */
export function addCalendarDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function utcDateOnly(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function isoWeekday(isoDate: string): number {
  const day = utcDateOnly(isoDate).getUTCDay();
  return day === 0 ? 7 : day;
}

export function countWorkingDays(
  startIso: string,
  endIso: string,
  workingDays: readonly number[],
): number {
  if (startIso > endIso) return 0;
  const allowed = new Set(workingDays);
  let count = 0;
  for (let cursor = startIso; cursor <= endIso; cursor = addCalendarDays(cursor, 1)) {
    if (allowed.has(isoWeekday(cursor))) count += 1;
  }
  return count;
}

/** Minutes between two "HH:MM" wall-clock times. Overnight ranges return 0. */
export function minutesBetween(start: string, end: string): number {
  const [startHour = 0, startMinute = 0] = start.split(':').map(Number);
  const [endHour = 0, endMinute = 0] = end.split(':').map(Number);
  return Math.max(0, endHour * 60 + endMinute - (startHour * 60 + startMinute));
}
