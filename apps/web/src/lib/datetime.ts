/**
 * Date display that renders identically on the server and in the browser.
 *
 * `toLocaleString` output depends on each runtime's ICU/CLDR data (Node and
 * browsers differ, e.g. "23 Dec 2026, 14:05" vs "23 Dec 2026 at 14:05"),
 * which causes React hydration mismatches. Here only numeric parts come from
 * Intl (stable everywhere) and the text is assembled by us.
 *
 * Times are shown in the organization timezone. The first release has one
 * organization in Asia/Karachi; pass `timeZone` when that changes.
 */
export const DISPLAY_TIME_ZONE = 'Asia/Karachi';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatters = new Map<string, Intl.DateTimeFormat>();

function partsIn(date: Date, timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, formatter);
  }
  const map: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) map[part.type] = part.value;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: map.hour === '24' ? '00' : (map.hour ?? '00'),
    minute: map.minute ?? '00',
  };
}

function parse(value: string | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "23 Dec 2026, 14:05" */
export function formatDateTime(
  value: string | Date | null | undefined,
  fallback = '—',
  timeZone = DISPLAY_TIME_ZONE,
): string {
  const date = parse(value);
  if (!date) return fallback;
  const p = partsIn(date, timeZone);
  return `${p.day} ${MONTHS[p.month - 1]} ${p.year}, ${p.hour}:${p.minute}`;
}

/** "23 Dec 2026" */
export function formatDate(
  value: string | Date | null | undefined,
  fallback = '—',
  timeZone = DISPLAY_TIME_ZONE,
): string {
  const date = parse(value);
  if (!date) return fallback;
  const p = partsIn(date, timeZone);
  return `${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
}

/** "14:05" */
export function formatTime(
  value: string | Date | null | undefined,
  fallback = '—',
  timeZone = DISPLAY_TIME_ZONE,
): string {
  const date = parse(value);
  if (!date) return fallback;
  const p = partsIn(date, timeZone);
  return `${p.hour}:${p.minute}`;
}

/**
 * Calendar date "YYYY-MM-DD" in the display timezone, shifted by whole days.
 * Unlike `toISOString().slice(0, 10)`, this is "today" for the organization,
 * not for UTC (which is yesterday in Pakistan between 00:00 and 05:00).
 */
export function calendarDate(
  offsetDays = 0,
  now = new Date(),
  timeZone = DISPLAY_TIME_ZONE,
): string {
  const p = partsIn(now, timeZone);
  const shifted = new Date(Date.UTC(p.year, p.month - 1, p.day + offsetDays));
  return shifted.toISOString().slice(0, 10);
}
