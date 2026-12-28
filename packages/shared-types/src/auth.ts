import type { PermissionKey } from './permissions';

export const SESSION_COOKIE_DEFAULT = 'hey_session';
/** Readable (non-HttpOnly) cookie carrying the CSRF token for double-submit. */
export const CSRF_COOKIE = 'hey_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export interface AuthOrganization {
  id: string;
  name: string;
  slug: string;
  timezone: string;
}

/** The signed-in user as returned by GET /auth/me and login. */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  timezone: string;
  organization: AuthOrganization;
  /**
   * Organization-level permissions, for showing or hiding UI only. The API
   * re-checks every request; never treat this list as authorization.
   */
  permissions: PermissionKey[];
  /** Whether optional TOTP two-factor sign-in is on for this user (P1-10). */
  twoFactorEnabled: boolean;
  /** True when an admin issued a temporary password and the user must change it. */
  mustChangePassword: boolean;
}

/** POST /users: admin-created account. The temporary password is shown once. */
export interface CreatedAccount {
  user: import('./people').UserDetail;
  temporaryPassword: string;
}

/** Local testing only. Returned by GET /auth/quick-login-users outside production. */
export interface QuickLoginUser {
  id: string;
  name: string;
  email: string;
  status: 'INVITED' | 'ACTIVE' | 'DEACTIVATED';
  roles: string[];
}

export interface SessionSummary {
  id: string;
  current: boolean;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
}

/** POST /auth/login: a session, or a second step when 2FA is on. */
export type LoginResponse =
  { user: AuthUser } | { twoFactorRequired: true; challengeToken: string; expiresAt: string };

export interface TwoFactorSetup {
  /** Base32 secret for manual entry in an authenticator app. */
  secret: string;
  /** otpauth:// URL to show as a QR code. */
  otpauthUrl: string;
}

export interface RecoveryCodes {
  /** Shown once. Each works one time. */
  recoveryCodes: string[];
}
