import { describe, expect, it } from 'vitest';
import { toQueryString } from './api';
import { formatMinutes, hoursToMinutes } from './format';

describe('formatMinutes', () => {
  it.each([
    [null, '—'],
    [0, '0 h'],
    [2400, '40 h'],
    [2250, '37 h 30 m'],
  ])('%p → %p', (input, expected) => {
    expect(formatMinutes(input)).toBe(expected);
  });
});

describe('hoursToMinutes', () => {
  it('converts hours to integer minutes', () => {
    expect(hoursToMinutes('40')).toBe(2400);
    expect(hoursToMinutes('37.5')).toBe(2250);
    expect(hoursToMinutes('  ')).toBeNull();
  });

  it('flags invalid input as NaN', () => {
    expect(hoursToMinutes('-1')).toBeNaN();
    expect(hoursToMinutes('abc')).toBeNaN();
  });
});

describe('toQueryString', () => {
  it('drops empty values and encodes the rest', () => {
    expect(toQueryString({ q: 'a b', status: '', page: 1, x: undefined })).toBe('?q=a+b&page=1');
    expect(toQueryString({})).toBe('');
  });
});
