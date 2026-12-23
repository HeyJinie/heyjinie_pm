# ADR 002: Server-side sessions in HTTP-only cookies

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

PRD 4.1 and 9.1 require secure cookies, session revocation, a device list, CSRF protection and no secrets in the browser. Browser-stored JWTs cannot be revoked instantly and are exposed to XSS.

## Decision

Opaque random session tokens in an HTTP-only, `SameSite=Lax` cookie (`Secure` in every HTTPS environment). The `user_sessions` table stores only a SHA-256 hash of the token. The browser calls the API through the Next.js same-origin `/api/v1` proxy. State-changing requests need a CSRF token (double-submit) in addition to SameSite. `POST /auth/refresh` is not implemented: sessions slide on activity up to an absolute lifetime.

Details: [docs/architecture/authentication.md](../architecture/authentication.md).

## Consequences

- Instant revocation (admin, logout, password reset) by updating one row.
- One database or Redis lookup per authenticated request; cache in Redis if latency requires it.
- Mobile or third-party clients would need a separate token design later.
