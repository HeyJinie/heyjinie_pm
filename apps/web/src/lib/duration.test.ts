import { describe, expect, it } from 'vitest';
import { durationError, formatMinutes, toMinutes } from './duration';

/**
 * TDD spec: time is stored as whole minutes, but people think in minutes,
 * hours or working days (1 day = 8 hours). One entry is at most 24 hours.
 */
describe('toMinutes', () => {
  it('keeps minutes as they are', () => {
    expect(toMinutes('30', 'minutes')).toBe(30);
  });

  it('converts hours, including fractions', () => {
    expect(toMinutes('2', 'hours')).toBe(120);
    expect(toMinutes('1.5', 'hours')).toBe(90);
  });

  it('converts working days at 8 hours each', () => {
    expect(toMinutes('1', 'days')).toBe(480);
    expect(toMinutes('0.5', 'days')).toBe(240);
  });

  it('accepts a decimal comma and surrounding spaces', () => {
    expect(toMinutes(' 1,5 ', 'hours')).toBe(90);
  });

  it('rounds to a whole minute', () => {
    expect(toMinutes('0.33', 'hours')).toBe(20);
  });

  it('returns null for empty or non-numeric input', () => {
    expect(toMinutes('', 'hours')).toBeNull();
    expect(toMinutes('abc', 'hours')).toBeNull();
    expect(toMinutes('1h', 'hours')).toBeNull();
  });
});

describe('durationError', () => {
  it('accepts a normal entry', () => {
    expect(durationError('45', 'minutes')).toBeNull();
    expect(durationError('3', 'days')).toBeNull();
  });

  it('asks for a number', () => {
    expect(durationError('', 'hours')).toBe('Enter the time as a number.');
    expect(durationError('x', 'hours')).toBe('Enter the time as a number.');
  });

  it('rejects zero and negative time', () => {
    expect(durationError('0', 'hours')).toBe('Time must be at least 1 minute.');
    expect(durationError('-2', 'hours')).toBe('Time must be at least 1 minute.');
  });

  it('rejects more than 24 hours in one entry', () => {
    expect(durationError('25', 'hours')).toBe('One entry can be at most 24 hours. Split it up.');
    expect(durationError('4', 'days')).toBe('One entry can be at most 24 hours. Split it up.');
  });
});

describe('formatMinutes', () => {
  it('shows minutes, hours or both', () => {
    expect(formatMinutes(30)).toBe('30 min');
    expect(formatMinutes(120)).toBe('2 h');
    expect(formatMinutes(90)).toBe('1 h 30 min');
    expect(formatMinutes(480)).toBe('8 h');
  });
});
