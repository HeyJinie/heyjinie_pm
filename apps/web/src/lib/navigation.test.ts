import { describe, expect, it } from 'vitest';
import { findNavItem, isAvailable, MAIN_NAV } from './navigation';

describe('MAIN_NAV', () => {
  it('follows PRD 5.2 order', () => {
    expect(MAIN_NAV.map((item) => item.label)).toEqual([
      'Dashboard',
      'My Work',
      'Projects',
      'Teams',
      'Employees',
      'Backlog',
      'Sprints',
      'Board',
      'Time Tracking',
      'Team Chat',
      'AI Assistant',
      'Automation',
      'Analytics',
      'Integrations',
      'Administration',
    ]);
  });

  it('has unique hrefs', () => {
    const hrefs = MAIN_NAV.map((item) => item.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});

describe('findNavItem', () => {
  it('matches nested paths to their section', () => {
    expect(findNavItem('/projects/HEY/board')?.label).toBe('Projects');
    expect(findNavItem('/admin/users')?.label).toBe('Administration');
  });

  it('does not match on a shared prefix only', () => {
    expect(findNavItem('/timeline')).toBeUndefined();
  });
});

describe('isAvailable', () => {
  it('marks later-phase sections unavailable unless they shipped live', () => {
    const chat = MAIN_NAV.find((item) => item.href === '/chat')!;
    expect(isAvailable(chat, 1)).toBe(true);
    expect(isAvailable({ ...chat, live: false }, 1)).toBe(false);
    expect(isAvailable({ ...chat, live: false }, 2)).toBe(true);
  });
});
