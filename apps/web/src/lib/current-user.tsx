'use client';

import type { AuthUser, PermissionKey } from '@hey/shared-types';
import { createContext, useContext, type ReactNode } from 'react';
import { hasPermission } from './permissions';

const CurrentUserContext = createContext<AuthUser | null>(null);

export function CurrentUserProvider({ user, children }: { user: AuthUser; children: ReactNode }) {
  return <CurrentUserContext.Provider value={user}>{children}</CurrentUserContext.Provider>;
}

export function useCurrentUser(): AuthUser {
  const user = useContext(CurrentUserContext);
  if (!user) throw new Error('useCurrentUser must be used inside the signed-in app shell');
  return user;
}

/** UI-only: hides controls. The API enforces every request regardless. */
export function useCan(...keys: PermissionKey[]): boolean {
  return hasPermission(useCurrentUser(), ...keys);
}
