# Authentication and sessions

**Status:** Design approved in Phase 0 (ADR 002). Implementation: Phase 1, tasks P1-01 to P1-11.

This is the login foundation that the Phase 0 exit criteria require to be documented. The `user_sessions` table and the session environment variables already exist. The endpoints below are built in Phase 1.

## Principles

1. The browser never holds a credential it can read. The session token is in an HTTP-only cookie.
2. The server decides identity and organization from the session on every request. Client-supplied user or organization IDs are never trusted for authorization (PRD 1.3).
3. Every session can be revoked instantly.
4. Secrets, passwords and tokens never appear in logs, audit payloads or API responses.

## Request path

```text
Browser ──same-origin──▶ Next.js /api/v1/* rewrite ──▶ NestJS /api/v1/*
         cookie: hey_session=<opaque token>
```

Because the browser only talks to its own origin, the cookie is first-party, CORS stays narrow, and `SameSite=Lax` already blocks most cross-site request forgery.

## Session token

| Property | Value |
| --- | --- |
| Token | 32 random bytes (`crypto.randomBytes`), base64url |
| Stored | `user_sessions.token_hash` = SHA-256 of the token. A database leak does not expose usable tokens. |
| Cookie | `hey_session` (`SESSION_COOKIE_NAME`), `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when `COOKIE_SECURE=true` (required in production) |
| Idle timeout | `last_seen_at` is refreshed at most once every 5 minutes. A session idle for more than 24 hours is rejected. |
| Absolute lifetime | `expires_at` = created + `SESSION_TTL_HOURS` (default 168 hours, 7 days) |
| Revocation | Set `revoked_at` and `revoked_reason` (`logout`, `admin`, `password_reset`, `deactivated`) |

There is no refresh-token endpoint. `POST /auth/refresh` from PRD 8.2 applies only if refresh tokens are chosen, and they are not.

## Flows (Phase 1)

### Login: `POST /auth/login`

1. Normalize the email (lower-cased and trimmed) and look up the user within the organization.
2. Verify the password with Argon2id (`argon2` package, OWASP parameters: m=19 MiB, t=2, p=1). If the user does not exist, still run a dummy verification so response timing does not reveal which emails exist.
3. Reject users who are `INVITED` (no password yet) or `DEACTIVATED`, with the same generic error message.
4. If TOTP is enabled, return a short-lived challenge instead of a session. `POST /auth/2fa/verify` completes the login.
5. Create the session row, set the cookie, update `last_login_at`, and write the audit event `auth.login.succeeded`.
6. Failed attempts write `auth.login.failed` and count toward throttling.

### Local quick login (opt-in, never production)

Password-less sign-in for local testing. **Off unless** `QUICK_LOGIN_ENABLED=true`, and then `QUICK_LOGIN_ORGANIZATION` (an organization slug) is required. The API refuses to start with it on when `NODE_ENV=production`.

- `GET /auth/quick-login-users` lists the **active** accounts of that organization only (name, email, status, roles).
- `POST /auth/quick-login` signs in an active user of that organization and writes `auth.login.succeeded` with `quickLogin: true`. Anyone else (invited, deactivated, another organization, unknown) gets the generic 401.
- When off, both routes return 404 in every environment.

Tests: `src/config/env.spec.ts` and `test/quick-login.e2e-spec.ts` (written test-first).

### Throttling and brute force

- Per IP: 10 login attempts a minute (`@nestjs/throttler`, Redis store so limits hold across instances).
- Per account: after 5 consecutive failures, require an exponential delay of up to 15 minutes. The counter is in Redis and resets on success. The account is never permanently locked, so an attacker cannot lock users out.

### Logout: `POST /auth/logout`

Revoke the current session, clear the cookie, and write the audit event.

### Session check on each request

An `AuthGuard`, global with an `@Public()` opt-out:

1. Read the cookie and hash it. Find a session with `revoked_at IS NULL`, `expires_at > now()`, idle time within the limit, and a user whose status is `ACTIVE`.
2. Attach `{ userId, organizationId, sessionId }` to the request. Permission guards (P1-18) use only this context.
3. If any check fails, return `401 UNAUTHENTICATED` and clear the cookie.

### CSRF

`SameSite=Lax` plus a double-submit token. On login the API sets a readable `hey_csrf` cookie with a random value. The web client sends it back in the `X-CSRF-Token` header on every POST, PUT, PATCH and DELETE. The API rejects mismatches with `403`. GET requests must never change state.

### Password reset: `POST /auth/forgot-password`, `POST /auth/reset-password`

- The response is always `202`, whether or not the email exists.
- The token is 32 random bytes. Only its SHA-256 hash is stored, in `password_reset_tokens`. It expires after 30 minutes and works once.
- A successful reset revokes every session for that user and writes an audit event.

### Invitations: `POST /auth/accept-invitation`

An admin creates an invitation for a user in the `INVITED` state. The invitation token follows the same hashed, expiring, single-use rules, with a 7-day expiry. Accepting it sets the password, sets the user to `ACTIVE` and starts a session.

### Devices and admin revocation

`GET /auth/sessions` lists the caller's active sessions (user agent, IP, last seen). A user can revoke their own sessions. An admin can revoke any user's sessions (P1-05). Deactivating a user revokes all of their sessions in the same transaction.

### Optional two-step sign-in (TOTP, P1-10)

Implemented 24 Dec 2026, test-first (`src/auth/two-factor.spec.ts`, `test/two-factor.e2e-spec.ts`).

- **Algorithm:** RFC 6238 TOTP (HMAC-SHA1, 30-second steps, 6 digits), built on `node:crypto` and checked against the RFC test vectors. One step of clock drift either side is accepted.
- **Setup:** `POST /auth/2fa/setup` returns a base32 secret and an `otpauth://` URL (shown as a QR code). `POST /auth/2fa/enable` with a valid code turns 2FA on and returns 10 recovery codes **once**.
- **Sign-in:** with 2FA on, a correct password returns `{ twoFactorRequired, challengeToken, expiresAt }` and **no session**. `POST /auth/2fa/verify` with a 6-digit code or a recovery code creates the session. Challenges last 5 minutes, allow 5 wrong codes, work once, and only their SHA-256 hash is stored.
- **No replay:** the last accepted time step is stored, so each code works once. Recovery codes work once.
- **At rest:** the secret is AES-256-GCM encrypted with a key derived from `SESSION_SECRET` (HKDF). Recovery codes are stored as SHA-256 hashes. Rotating `SESSION_SECRET` means users set up 2FA again.
- **Manage:** `POST /auth/2fa/recovery-codes` (needs a current code) and `POST /auth/2fa/disable` (password and code). An admin with `users.deactivate` can `POST /users/:id/2fa/reset` for a lost phone (same organization only).
- **Audit:** `auth.2fa.enabled`, `auth.2fa.challenge_issued`, `auth.2fa.failed`, `auth.login.succeeded` (with `twoFactor: totp | recovery_code`), `auth.2fa.recovery_codes_regenerated`, `auth.2fa.disabled`, `user.2fa.reset`. No secrets or codes are logged.
- **Quick login** (local testing only) does not ask for a code.

## Configuration

| Variable | Purpose |
| --- | --- |
| `SESSION_SECRET` | At least 32 characters. Used for HMAC signing of CSRF values and for encryption keys. The API refuses to start in production with the example value. |
| `SESSION_COOKIE_NAME` | Defaults to `hey_session` |
| `SESSION_TTL_HOURS` | Absolute lifetime, from 1 to 720 hours |
| `COOKIE_SECURE` | Must be `true` in production. Validated at startup. |
| `TRUST_PROXY_HOPS` | Set to `1` behind Nginx so client IPs are correct for throttling and audit |

## Tests required in Phase 1 (from PRD 4.1)

- A valid login creates a session. A wrong password or unknown email returns the same error.
- Deactivated and invited users cannot log in.
- Protected endpoints return 401 without a cookie, with a revoked session, or with an expired session.
- Logout and admin revocation take effect on the very next request.
- Reset tokens are single-use and expire. A reset revokes existing sessions.
- A state-changing request without a valid CSRF token is rejected.
- Throttling triggers on repeated failures.
