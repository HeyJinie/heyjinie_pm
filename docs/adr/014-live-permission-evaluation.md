# ADR 014: Evaluate permissions live on every request

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

PRD 4.1 says: "Rotate session identifiers after login and privilege changes." Rotation defends against systems that copy a user's privileges into the session or a token, which then goes stale or can be reused after the privileges change. In this system, an administrator usually changes someone else's roles. That person's session cookie cannot be rotated from the administrator's request.

## Decision

- **No privileges in the session.** A session row records only who the user is: user, organization, expiry and revocation. `PermissionsGuard` resolves permissions from `user_roles` and `role_permissions` on every request, so a role change applies on the target user's very next request, on every device.
- **Rotation on login.** Login always creates a new session row and token. Tokens presented before login are never upgraded (no session fixation).
- **Changes that must cut access now.** These revoke sessions outright, which is stronger than rotating them:
  - deactivating a user
  - a password reset
  - an admin "sign out all devices"
- **Own privilege change** (future, for example accepting elevated rights): `SessionService` can issue a fresh session and revoke the old one. Nothing does this yet.

## Consequences

- No window in which revoked permissions keep working.
- One small indexed query per authenticated request. Cache it in Redis, with invalidation on role changes, if profiling shows a need.
- This satisfies the intent of the PRD requirement without rotating other users' cookies, which isn't possible.
