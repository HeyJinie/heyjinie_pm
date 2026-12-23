import { describe, expect, it } from 'vitest';
import { readCookie } from './api-client';
import { safeNextPath } from './redirects';

describe('safeNextPath', () => {
  it.each([
    ['/projects/HEY', '/projects/HEY'],
    ['/admin/users?tab=invited', '/admin/users?tab=invited'],
    [undefined, '/dashboard'],
    ['', '/dashboard'],
    ['https://evil.example', '/dashboard'],
    ['//evil.example', '/dashboard'],
    ['/\\evil.example', '/dashboard'],
    ['javascript:alert(1)', '/dashboard'],
    ['/login', '/dashboard'],
    [['/teams', '/x'], '/teams'],
  ])('%p → %p', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});

describe('readCookie', () => {
  it('reads a cookie among others', () => {
    expect(readCookie('a=1; hey_csrf=abc%2Fdef; b=2', 'hey_csrf')).toBe('abc/def');
  });

  it('returns null when absent or a prefix only matches', () => {
    expect(readCookie('hey_csrf_old=x', 'hey_csrf')).toBeNull();
    expect(readCookie('', 'hey_csrf')).toBeNull();
  });
});
