import { z } from 'zod';

export const uuidSchema = z.uuid();

/** Normalized email: trimmed and lower-cased before validation. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'Enter a valid email address' }).max(254));

/** IANA timezone name, e.g. "Asia/Karachi". */
export const timezoneSchema = z.string().refine(
  (value) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  },
  { message: 'Unknown timezone' },
);

/** Non-negative integer duration in minutes. Durations are never floats (PRD 1.3). */
export const durationMinutesSchema = z.number().int().min(0);
