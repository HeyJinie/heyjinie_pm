import type { AuthUser, PermissionKey } from '@hey/shared-types';

/**
 * UI-only permission check: hides controls the user cannot use. The API
 * enforces every request regardless (PRD 1.3: never trust the client).
 */
export function hasPermission(
  user: Pick<AuthUser, 'permissions'>,
  ...keys: PermissionKey[]
): boolean {
  return keys.every((key) => user.permissions.includes(key));
}

export function hasAnyPermission(
  user: Pick<AuthUser, 'permissions'>,
  keys: readonly PermissionKey[],
): boolean {
  return keys.some((key) => user.permissions.includes(key));
}
