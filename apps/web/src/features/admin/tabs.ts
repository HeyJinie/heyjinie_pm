import type { PermissionKey } from '@hey/shared-types';

export const ADMIN_TABS: { href: string; label: string; anyOf: PermissionKey[] }[] = [
  {
    href: '/admin/users',
    label: 'Employees',
    anyOf: ['users.create', 'users.update', 'users.deactivate', 'roles.manage'],
  },
  { href: '/admin/roles', label: 'Roles & permissions', anyOf: ['roles.manage'] },
  { href: '/admin/departments', label: 'Departments', anyOf: ['departments.manage'] },
  { href: '/admin/teams', label: 'Teams', anyOf: ['teams.manage'] },
  { href: '/admin/settings', label: 'Organization', anyOf: ['organization.manage'] },
  { href: '/admin/sprints', label: 'Sprint overview', anyOf: ['reports.read_organization'] },
  { href: '/admin/audit', label: 'Audit log', anyOf: ['audit.read'] },
];

/** First admin tab the user can open, for the /admin landing redirect. */
export function firstAdminTab(permissions: readonly PermissionKey[]): string {
  return (
    ADMIN_TABS.find((tab) => tab.anyOf.some((key) => permissions.includes(key)))?.href ??
    '/dashboard'
  );
}
