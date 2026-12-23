import { formatDateTime as formatSharedDateTime } from '@/lib/datetime';
import type { UserStatus } from '@hey/shared-types';

export const STATUS_LABEL: Record<UserStatus, string> = {
  ACTIVE: 'Active',
  INVITED: 'Invited',
  DEACTIVATED: 'Deactivated',
};

export const STATUS_VARIANT: Record<UserStatus, 'success' | 'warning' | 'outline'> = {
  ACTIVE: 'success',
  INVITED: 'warning',
  DEACTIVATED: 'outline',
};

export const WEEKDAYS = [
  { value: 1, short: 'Mon' },
  { value: 2, short: 'Tue' },
  { value: 3, short: 'Wed' },
  { value: 4, short: 'Thu' },
  { value: 5, short: 'Fri' },
  { value: 6, short: 'Sat' },
  { value: 7, short: 'Sun' },
] as const;

/** Integer minutes → "40 h" or "37 h 30 m". Durations are never floats (PRD 1.3). */
export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '—';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} m`;
}

/** Whole hours from a text field → integer minutes, or null when empty. */
export function hoursToMinutes(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const hours = Number(trimmed);
  if (!Number.isFinite(hours) || hours < 0) return Number.NaN;
  return Math.round(hours * 60);
}

/** Last-sign-in style display: 'Never' when there is no value. */
export function formatDateTime(iso: string | null): string {
  return formatSharedDateTime(iso, 'Never');
}
