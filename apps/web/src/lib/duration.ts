export type DurationUnit = 'minutes' | 'hours' | 'days';

/** One working day, for logging time in days. */
export const HOURS_PER_DAY = 8;
/** The API accepts 1 minute up to 24 hours per worklog entry. */
export const MAX_ENTRY_MINUTES = 24 * 60;

const MINUTES_PER_UNIT: Record<DurationUnit, number> = {
  minutes: 1,
  hours: 60,
  days: HOURS_PER_DAY * 60,
};

/** Parses what the person typed (decimal comma allowed) into whole minutes, or null. */
export function toMinutes(value: string, unit: DurationUnit): number | null {
  const text = value.trim().replace(',', '.');
  if (!/^-?\d*\.?\d+$/.test(text)) return null;
  return Math.round(Number(text) * MINUTES_PER_UNIT[unit]);
}

/** A message for the person if the entry cannot be saved, otherwise null. */
export function durationError(value: string, unit: DurationUnit): string | null {
  const minutes = toMinutes(value, unit);
  if (minutes === null) return 'Enter the time as a number.';
  if (minutes < 1) return 'Time must be at least 1 minute.';
  if (minutes > MAX_ENTRY_MINUTES) return 'One entry can be at most 24 hours. Split it up.';
  return null;
}

/** 30 -> "30 min", 90 -> "1 h 30 min", 480 -> "8 h". */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
