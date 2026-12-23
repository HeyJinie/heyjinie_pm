# Security review notes

Date: 23 December 2026. Scope: local first-release build.

## Controls in place

- Cookie sessions, CSRF double-submit, Argon2id passwords, login throttling.
- Server-side permission checks on every protected route. Client permission lists only hide UI.
- Organization and project membership guards. Guessed UUIDs return 404 for private projects.
- GitHub webhooks verify `X-Hub-Signature-256` against the raw body and ignore duplicate delivery IDs.
- GitHub and AI secrets stay on the API. The browser never receives them.
- Uploads check extension, declared MIME type and file signature.
- AI retrieval is limited to records the caller can already see. Drafts do not change tickets until the user accepts a proposal.
- Helmet headers, request IDs, and redacted structured logs.

## Residual risks

- Optional TOTP (P1-10) is not implemented.
- Production TLS, WAF and secret rotation belong to the hosting environment.
- Local GitHub install is allowed outside production when App credentials are missing. Production must use the App install flow.
- Quick login is disabled when `NODE_ENV=production`.
- Load and restore drills on this machine cover the local Compose stack only.

## Checks performed

- Auth, tenant isolation, ticket, project, scrum and collaboration e2e suites.
- Webhook rejection of a bad signature and idempotent replay.
- AI 503 when the provider is not configured.
- Cross-organization reads of worklogs, chat and reports return 404.
