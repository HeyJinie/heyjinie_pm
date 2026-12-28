# Implementation Status

**Date:** 23 December 2026
**Current milestone:** Phases 0–4 are in the local app. Phase 5 local hardening docs and checks are done.
**Active phase:** Local first release. Production deploy, hosted alerts and a full staging load run stay outside this workspace.

## Team tools and fixes (23 Dec 2026, evening)

**Built:**
- **P1-09 Profile.** `/profile` (also linked from your name in the top bar):
  - edit your own name, timezone, working days and hours, and skills
  - upload or remove a photo (PNG, JPEG or WebP, up to 2 MB; the bytes are checked)
  - list and sign out your devices

  Designation, department, manager and roles stay with admins. Photos show everywhere avatars appear. Each one is served through `GET /users/:id/avatar`, which redirects to a 60-second signed URL and is visible only within your organization.
- **P1-39 Saved filters and bulk edit.** The ticket list has more filters: type, priority, assignee and label.
  - **Saved filters** are private by default and can be shared with the project. Only the owner can change or delete one.
  - **Bulk edit:** select up to 100 tickets and set assignee, priority, status, label or due date. Each ticket goes through the normal rules for permissions, workflow, history and notifications, and you get a result for each ticket.
- **P1-41 Ticket templates.** A new project **Templates** tab (managing needs `tickets.manage_fields`). The New ticket page has "Start from a template", which pre-fills type, priority, title prefix, description, acceptance criteria, estimate, points and labels.

**Fixed (from the code review):**
- **Manual GitHub install** is now always blocked in production.
- **GitHub install tenant isolation:** an installation linked to another organization returns 409 and is left untouched.
- **Hydration warning.** Three causes fixed:
  - dates are formatted the same way on the server and in the browser (`lib/datetime.ts`)
  - the Time page's "today" now uses the organization's day, not UTC (UTC is still yesterday in Pakistan before 05:00)
  - `<html>`/`<body>` tolerate attributes added by browser extensions

  The Time page also no longer pre-fills `HEY-101`.

**Quick login (24 Dec, test-first):** now off unless `QUICK_LOGIN_ENABLED=true`, limited to the organization in `QUICK_LOGIN_ORGANIZATION` (active users only), and startup fails if it is enabled in production. 6 config tests and 9 e2e tests, written before the change.

**Database:** migration `20261223200000_profile_filters_templates` adds `users.avatar_file_id`, `saved_ticket_filters` and `ticket_templates`.

**CI:** the integration job now starts SeaweedFS for upload tests. The command was verified locally; CI itself runs once the code is committed.

**Tests:**
- Unit: 116 (API 49, web 35, shared 32).
- E2E: 97 in 10 suites (14 new).
- Lint, typecheck, format, build, migration drift and audit: all clean.
- Live check through the web proxy: profile, photo upload and display, template, bulk edit of 3 tickets, shared filter.

## Current release

Done in the running app:
- Scrum board with filters, swimlanes, WIP limits, keyboard moves and Socket.IO refresh.
- Sprint burndown, burnup, velocity, carryover and scope counts.
- Worklogs, one timer per user, abandoned-timer stop after 12 hours, timesheets and CSV.
- In-app notifications, email queue, preferences and unread badge.
- Chat channels of every type, DMs, threads, messages, search, pins, edits, deletes and attachments.
- Dashboard sprint progress and team workload. My Work recently viewed, worklog summary and personal calendar.
- Ticket comment replies.
- GitHub local install, repository mapping, signed webhooks, branch/commit/PR linking.
- Automation rules, dry-run, execution log, retries, and no auto-Done on merge.
- AI drafts that fail closed without `AI_API_KEY`, with confirmation before ticket changes.
- Organization, project, team and employee reports with CSV/PDF export.

Still open: optional P1-09 and P1-10, deferred P1-39 to P1-41, and production hosting.

**Tests, 23 Dec 2026:** 105 unit, 83 e2e. Lint, typecheck and format clean.

Operations: [local development](operations/local-development.md), [backup](operations/backup-restore.md), [monitoring](operations/monitoring.md), [security review](operations/security-review.md), [release checklist](operations/release-checklist.md).

## Phase 2 progress

### Block 1: Backlog and sprints (P2-01 to P2-06, P2-10)

Done:
- Ranked project backlog with search, filters, epic grouping, drag-and-drop ranking, keyboard up/down, and bulk move into a sprint.
- Sprint create, edit, start and complete. One active sprint per project. A ticket cannot sit in two planned or active sprints.
- Capacity from member working days and hours, with a manual override. Story points stay separate from minute estimates.
- Completing a sprint records metrics and moves incomplete tickets to the backlog or a planned sprint, keeping membership history.
- Screens: `/backlog`, `/sprints`, project Backlog and Sprints tabs, and sprint planning.

**Tests, 23 Dec 2026:** 105 unit, 72 e2e. Lint, typecheck and format clean.

## Phase 1 progress

### Block 6: Dashboard, My Work and close-out (P1-43 to P1-48)

Done:
- Dashboard: assigned, overdue, upcoming deadlines, active projects and recent ticket activity.
- My Work: assigned to me, reported by me, watching.
- Audit log viewer for users with `audit.read`. Developers receive 403.
- Seed sample tickets now have due dates, a QA watcher and creation activity.
- Phase 1 e2e: invite → activate → sign in → create project → create ticket → assign.

Deferred with Phase 2: sprint progress, team workload, recently viewed, worklog summary and personal calendar.

**Tests, 23 Dec 2026:** 100 unit, 69 e2e. Lint, typecheck and format clean.

### Block 5: Workflows and tickets (P1-28 to P1-42)

Done:
- Default Scrum workflow copied onto each project. Statuses and transitions are editable per project.
- Transition engine: allowed moves, role gates, blocker reason, acceptance criteria and code-review link.
- Tickets with labels, watchers, links, parent/epic, comments, @mentions, attachments, status history and activity.
- Ticket numbers such as `HEY-101`, allocated with a locked per-project counter.
- Screens: ticket list, create, detail and workflow settings.

Deferred: P1-39 bulk edit/saved filters, P1-40 custom field UI (tables exist), P1-41 ticket templates.

**Tests, 23 Dec 2026:** 95 unit, 65 e2e. Lint, typecheck and format clean. Ticket numbering skips any number already stored if the counter lags.

### Block 4: Projects and membership (P1-19, P1-23 to P1-27)

Done:
- Project create, edit, archive and restore with unique keys.
- Project members with project-specific roles.
- Access guards: non-members get 404 for private projects and guessed IDs.
- Components, milestones, linked teams, activity feed.
- Screens: list, create, overview, members, components, settings.
- Seed now includes HEY, TAC and JOBS without tickets.

**Tests, 23 Dec 2026:** 88 unit, 60 e2e. Lint, typecheck and format clean.

## Earlier Phase 1 progress

### Blocks 2 and 3: Organization, people, roles and permissions (P1-12 to P1-22)

Done:
- P1-12 to P1-18
- P1-21
- P1-04 and P1-05, which are now complete

Partial, finishing with projects (block 4):
- P1-14 (team workload view)
- P1-20 (project membership guards)
- P1-22 (cross-project tests)

Not started: P1-19, which arrives with projects.

**Database.** Migration `20261223082453_org_people_rbac` adds `departments`, `teams`, `team_members`, `permissions`, `roles`, `role_permissions` and `user_roles`.
- Organization settings columns: logo, locale, working days, working hours, date format.
- Employee profile columns: designation, department, manager, employment type, joined date, working days and hours, skills.
- Every cross-record link (manager, department head, team lead, team member, user role) uses a composite tenant foreign key.

**API.** 21 endpoints across users, invitations, roles, permissions, departments, teams and organization. The table and rules are in [architecture/authorization.md](architecture/authorization.md).

Key rules:
- Deny by default.
- `@RequirePermissions` on every admin route.
- **Anti-escalation:** you can't grant a permission you don't hold, whether through a role, an invitation or a role edit.
- At least one Super Admin must remain.
- No self-deactivation.
- Deactivation revokes all of the user's sessions and invitations.
- Request-body IDs are validated against the caller's organization.
- Every write is audited.

**Web:**
- **Administration**, gated by permission:
  - Employees: search, filters, pagination, invite, and a profile/roles/access editor.
  - Roles: permission matrix; locked items are those you lack.
  - Departments.
  - Teams: members, lead, capacity.
  - Organization settings.
- **Directory pages** for Employees and Teams.
- **Sidebar** shows only the sections the user can access. The API still enforces everything.

**Seed.**
- The 10 system roles with their permissions.
- Departments: Management, Development, Design, QA, Operations.
- Teams: Frontend, Backend, Mobile, UI/UX, QA.
- Demo users get roles: admin is Super Admin, pm is Project Manager, dev is Developer, qa is QA Engineer.

**Test infrastructure.** E2E tests now run against a separate `<db>_test` database, migrated automatically, so they never write to development data. I removed 12 leftover test organizations that earlier runs had left in the dev database.

**Bug caught by the tests.** Organization Admin could not invite anyone: the default Employee role holds ticket permissions the admin role lacked, so the anti-escalation rule blocked it. Fixed by giving Organization Admin the baseline work permissions. A unit test now guards this.

**Tests, 23 Dec 2026:**
- Unit: 85 (API 37, web 28, shared 20).
- E2E: 56, including 22 new ones for RBAC, escalation, tenant isolation, departments, teams and settings.
- Lint, typecheck, format, build, migration drift check and audit: all clean.
- Live check through the web proxy: the admin sees all 6 admin screens. The developer sees no Administration menu, gets the permission-denied page at `/admin/users`, and can use the directory.

**Not verified in a real browser.** Interactive clicks (dialogs, forms, saving) were not exercised in a browser in this session. The API behind every button is covered by e2e tests, and pages compile and render without errors. Please click through Administration once; the steps are below.

**Decisions:**
- ADR 014: permissions are evaluated live per request, instead of rotating other users' sessions after role changes.
- Two permissions added to the catalogue: `organization.manage` and `departments.manage`.

---

## Block 1 record

### Block 1: Authentication (P1-01 to P1-11) — done except P1-09 and P1-10, and part of P1-04 and P1-05

**Database.** Migration `20261223074153_auth_accounts_audit` adds:
- `user_invitations`
- `password_reset_tokens`
- `user_notification_preferences`
- `audit_logs`

Each child table has a composite tenant foreign key to `users`.

**API endpoints.** All are under `/api/v1/auth`.

| Endpoint | Access | Notes |
| --- | --- | --- |
| `POST /login` | Public | 10 requests/min per IP. Per-account backoff after 5 failures. One generic error for every failure. |
| `POST /logout` | Session + CSRF | Revokes the session immediately |
| `GET /me` | Session | Also refreshes the CSRF cookie |
| `POST /forgot-password` | Public | Always returns 202. Email is sent in the background. |
| `POST /reset-password` | Public | Single-use token, 30-minute expiry. Revokes all of the user's sessions. |
| `POST /accept-invitation` | Public | Activates the account and signs the user in |
| `GET /sessions` | Session | Lists the caller's devices |
| `DELETE /sessions/:id` | Session + CSRF | Revokes one of the caller's own sessions only |

**Security behaviour:**
- **Default:** every route needs a session unless it is marked `@Public()`.
- **Passwords:** Argon2id with OWASP parameters. Weaker hashes are upgraded at the next login.
- **Session tokens:** only a SHA-256 hash is stored.
- **Cookies:** HttpOnly, SameSite=Lax.
- **CSRF:** an HMAC token bound to the session.
- **Rate limits:** stored in Redis, falling back to memory if Redis is down.
- **Audit:** login success and failure, logout, reset requested and completed, and invitation accepted. Secrets are stripped from audit data.

**Email.** Sent over SMTP through nodemailer 10. Locally it goes to Mailpit; the inbox is at http://localhost:8025.

**Web:**
- Pages: `/login`, `/forgot-password`, `/reset-password`, `/invite/[token]`.
- Every app page requires sign-in, checked on the server.
- A user menu with sign-out.
- The dashboard shows a welcome with the user's name.
- Forms use React Hook Form with the same Zod schemas the API uses.
- Write requests send the CSRF header automatically.

**Seed.** Demo accounts `admin@`, `pm@`, `dev@` and `qa@demo.heyjinie.local`, using the password in `SEED_DEMO_PASSWORD`. Also `invited@demo.heyjinie.local`, with a fresh invitation link printed on every seed run.

**Quick login.** With `QUICK_LOGIN_ENABLED=true` (local only), the login screen lists the active users of `QUICK_LOGIN_ORGANIZATION`. Click one to sign in without a password. The endpoints return 404 in production.

**Tests, 23 Dec 2026:**
- Unit: 73 (API 37, web 21, shared 15).
- E2E: 34 (24 new auth acceptance tests).
- Lint, typecheck, format, build, migration drift check and audit: all clean.
- Manual run through the web proxy: signed-out redirect, login, welcome page, logout refused without CSRF and accepted with it, reset email arriving in Mailpit.

**Deviations:** nodemailer 10.6.5 instead of 7.x, because every 7.x release has unpatched high-severity advisories (ADR 013 addendum).

**Open items in this block:**
- Admin invite endpoint and UI (P1-04) and admin session revocation (P1-05). Both need roles and permissions, so they arrive with P1-16 and P1-21.
- Profile and avatar (P1-09) and 2FA (P1-10) are P1 priority and scheduled after the core blocks.

---

# Phase 0 record

## Phase 0 exit criteria

| Criterion | Result | Evidence |
| --- | --- | --- |
| Frontend and backend run locally | Met | `pnpm dev` ran both. Web `/dashboard` returned 200 and showed live health through the `/api/v1` proxy. API on :4000, Swagger at `/api/docs`. |
| Database migrations work | Met | `init_foundation` applied to empty databases. `prisma migrate diff --exit-code` reports schema and migrations in sync. Seed ran twice (idempotent). |
| CI builds and tests | Met locally; first GitHub run pending | `.github/workflows/ci.yml` defines verify, integration and audit jobs. Every step passed locally. It runs on GitHub once the repository is pushed. |
| Login foundation documented | Met | [architecture/authentication.md](architecture/authentication.md), ADR 002 |

## Completed work (Phase 0)

- **Monorepo:** pnpm 10 workspaces with `apps/web`, `apps/api`, `packages/shared-types`, `packages/shared-validation` and `packages/config`. Shared TypeScript strict presets, ESLint 9 flat config, Prettier, EditorConfig, `.nvmrc`.
- **Infrastructure:** Docker Compose with PostgreSQL 17, Redis 7, and SeaweedFS (S3) plus automatic bucket creation.
- **Database:** Prisma 6 schema and first migration for `organizations`, `users`, `user_sessions` and `system_settings`. UUIDs, `timestamptz`, snake_case, and a composite tenant foreign key from sessions to users. Idempotent dev seed with the Internal Company organization and its workweek setting.
- **API:** NestJS 11 skeleton with:
  - Zod environment validation that fails fast without echoing values and enforces production rules.
  - pino structured logs with request IDs and secret redaction.
  - The `{ data, meta }` response envelope and pagination via `Paginated`.
  - The `{ error }` envelope with stable error codes and no leaked internals.
  - `ZodValidationPipe` and shared pagination and sort schemas.
  - helmet, a CORS allowlist, cookie-parser, a 1 MB body limit, global throttling, shutdown hooks.
  - Readiness and liveness health checks for PostgreSQL and Redis.
  - Swagger.
- **Web:** Next.js 16 App Router with:
  - Tailwind 4 design tokens (light and dark), shadcn/ui primitives (Button, Card, Badge, Skeleton).
  - Standard UI state components (loading, empty, error with retry, permission denied, not found).
  - A responsive app shell: sidebar in PRD 5.2 order, mobile drawer, skip link.
  - A dashboard with a live system-status card.
  - Honest "planned for Phase N" pages for sections not yet built, and a 404 page.
  - A typed API client, TanStack Query, and security headers.
- **CI:** GitHub Actions running format, schema validation, lint, typecheck, unit tests and build. A second job applies migrations to an empty PostgreSQL, checks schema drift, seeds twice and runs e2e. A third job runs a dependency audit.
- **Docs:** ADRs 001–013, architecture overview, authentication design, data model, API conventions, local development runbook, README.

## Deviations and decisions recorded

- **ADR 009:** SeaweedFS replaces MinIO for local storage, because the MinIO images can no longer be pulled. Production stays any S3-compatible service.
- **ADR 013:** Pinned proven majors (TypeScript 5.9, NestJS 11, Prisma 6, ESLint 9) instead of the newest majors.
- **Security overrides** in `pnpm-workspace.yaml` for `effect` and `deepmerge-ts`. These are transitive dependencies of Prisma's config loader with high-severity advisories. After the override, the audit is clean and Prisma validate, generate, seed and e2e all still pass.
- **Auth screens:** The plan said Phase 0 would ship auth screens as placeholders. They were deferred to Phase 1 (P1-08), because a login form that cannot sign in would be the kind of mock UI PRD 1.1 forbids. Nav sections from later phases are labelled "Soon" and explain when they arrive.

## Test results (23 Dec 2026, local, Windows, Node 24.14)

| Suite | Result |
| --- | --- |
| `packages/shared-types` (Vitest) | 1 passed |
| `packages/shared-validation` (Vitest) | 14 passed |
| `apps/web` (Vitest) | 9 passed |
| `apps/api` unit (Jest) | 25 passed |
| `apps/api` e2e (Jest + Supertest, real PostgreSQL and Redis) | 10 passed |
| Lint, typecheck, format check, production build (web and API) | All clean |
| `pnpm audit --prod --audit-level high` | No known vulnerabilities |

Also checked by hand: with Redis stopped, `/health` returns 503 "degraded" and every other endpoint keeps working.

## Migration status

| Migration | Tables |
| --- | --- |
| `20261223072106_init_foundation` | `organizations`, `users`, `user_sessions`, `system_settings`; enum `user_status` |

## Known limitations

- CI has not run on GitHub yet. The repository is initialized locally with no commits and no remote.
- The throttler uses in-memory storage per instance. The Redis-backed store and per-route auth limits arrive with P1-06.
- No production Dockerfiles or Nginx config yet (Phase 5, ADR 011).
- No authentication. All current endpoints are public: health, plus Swagger outside production.
- Performance targets from PRD 10 have not been measured. Load tests are in Phase 5.

## Manual verification

1. `cp .env.example .env`, then set `SESSION_SECRET`.
2. `pnpm install && pnpm infra:up && pnpm db:deploy && pnpm db:seed`
3. `pnpm dev`, then open http://localhost:3000. The dashboard's System status card should show Operational, with PostgreSQL and Redis up.
4. Stop Redis with `docker stop hey-pm-redis-1`. Within 30 seconds the card shows Degraded. Start it again and the card recovers.
5. Open http://localhost:3000/chat. You should see "Team Chat is planned for Phase 2". http://localhost:3000/nope should show the 404 page.
6. Open http://localhost:4000/api/docs to see the Swagger UI.
7. Run `pnpm test` and `pnpm test:e2e`.

## Next milestone: Phase 1

Start at `P1-01` (schema for invitations, password reset tokens and notification preferences), then P1-02 (Argon2id login and sessions), following the build order in the task sheet. Suggested first, before Phase 1 code grows: push to GitHub so CI runs, and decide whether to do the Prisma 7 upgrade now (ADR 013).
