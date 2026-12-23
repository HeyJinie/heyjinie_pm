import { describe, expect, it } from 'vitest';
import { DEFAULT_ROLE, PERMISSION_KEYS, SUPER_ADMIN_ROLE, SYSTEM_ROLES } from './permissions';

const role = (key: string) => SYSTEM_ROLES.find((r) => r.key === key)!;

describe('SYSTEM_ROLES', () => {
  it('defines the ten PRD 3.1 roles with unique keys', () => {
    expect(SYSTEM_ROLES).toHaveLength(10);
    expect(new Set(SYSTEM_ROLES.map((r) => r.key)).size).toBe(10);
  });

  it('lists each permission at most once per role, all from the catalogue', () => {
    for (const r of SYSTEM_ROLES) {
      expect(new Set(r.permissions).size).toBe(r.permissions.length);
      for (const p of r.permissions) expect(PERMISSION_KEYS).toContain(p);
    }
  });

  it('gives Super Admin every permission', () => {
    expect([...role(SUPER_ADMIN_ROLE).permissions].sort()).toEqual([...PERMISSION_KEYS].sort());
  });

  it('lets an Organization Admin grant the default role (anti-escalation)', () => {
    const admin = new Set(role('org_admin').permissions);
    for (const p of role(DEFAULT_ROLE).permissions) expect(admin.has(p)).toBe(true);
  });

  it('keeps Viewer read-only', () => {
    for (const p of role('viewer').permissions) expect(p).toMatch(/\.read$/);
  });
});
