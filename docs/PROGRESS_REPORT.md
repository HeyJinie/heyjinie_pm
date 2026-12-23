# Progress Report

**Product:** Heyjinie PM, the internal project management and engineering operations platform
**Report date:** 23 December 2026
**Source of truth:** [`internal_project_management_platform_PRD.md`](../internal_project_management_platform_PRD.md) v1.0
**Related documents:** [Implementation plan](IMPLEMENTATION_PLAN.md) · [Task sheet](TASKSHEET.md) · [Implementation status](IMPLEMENTATION_STATUS.md) · [ADRs](adr/README.md)

---

## 1. Summary

| | |
| --- | --- |
| **Overall position** | Phases 0–4 are in the local app. Phase 5 local hardening is documented. Production hosting is still outside this workspace. |
| **What works today** | Core PM, Scrum, board, time, chat, notifications, GitHub linking, automation, AI drafts and reports |
| **What is next** | Optional P1-09/P1-10, deferred P1-39 to P1-41, then a hosted staging deploy if you want one. |
| **Quality gates** | 105 unit tests and 83 end-to-end tests pass. Lint, typecheck and format check are clean. Re-run on 23 December 2026. |
| **Runs locally** | Yes. Web `http://localhost:3000`, API `http://localhost:4000`. Health reports PostgreSQL and Redis up. See [section 9](#9-how-to-run-it). |
| **In git** | Repository initialized; **nothing committed yet** |

### Phase overview

| Phase | Scope | Estimate | Status |
| --- | --- | --- | --- |
| 0 | Foundation: monorepo, database, CI, app skeletons | 3–5 days | ✅ Complete |
| 1 | Core project management: auth, people, RBAC, projects, tickets, dashboard | 3–4 weeks | ✅ Complete, except optional and deferred items |
| 2 | Scrum and collaboration: backlog, sprints, board, time, chat, notifications | 3–4 weeks | ✅ Complete |
| 3 | GitHub and automation | 3–4 weeks | ✅ Complete |
| 4 | AI assistant and analytics | 3–4 weeks | ✅ Complete |
| 5 | Hardening and launch | 1–2 weeks | ✅ Local hardening done; production deploy remains |

### Phase 1 blocks

| Block | Tasks | Status |
| --- | --- | --- |
| 1. Authentication and accounts | P1-01 to P1-11 | ✅ Done, except optional P1-09 (profile/avatar) and P1-10 (2FA) |
| 2. Organization, departments, teams, employees | P1-12 to P1-16 | ✅ Done. Dashboard team workload is live. |
| 3. Roles and permissions | P1-17 to P1-22 | ✅ Done, including project-level membership guards |
| 4. Projects and membership | P1-19, P1-23 to P1-27 | ✅ Done |
| 5. Workflows and tickets | P1-28 to P1-42 | ✅ Done, except lower-priority P1-39 to P1-41 |
| 6. Dashboard, My Work, audit, seed, end-to-end tests | P1-43 to P1-48 | ✅ Done, including later sprint progress, team workload, recently viewed, worklog summary and personal calendar |

### Phase 2 blocks

| Block | Tasks | Status |
| --- | --- | --- |
| 1. Backlog and sprints | P2-01 to P2-06, P2-10 | ✅ Done |
| 2. Scrum board | P2-07 to P2-09 | ✅ Done, including swimlanes, WIP and live updates |
| 3. Sprint reports, time tracking, notifications, chat | P2-11 to P2-21 | ✅ Done |

### Phase 3–5 blocks

| Block | Tasks | Status |
| --- | --- | --- |
| GitHub integration | P3-01 to P3-06 | ✅ Done locally. App credentials are optional outside production. |
| Automation | P3-07 to P3-12 | ✅ Done. Merge never auto-completes a ticket. |
| AI assistant | P4-01 to P4-07, P4-13 | ✅ Done. Drafts fail closed without `AI_API_KEY`. |
| Analytics and reports | P4-08 to P4-12 | ✅ Done, including CSV and PDF export |
| Hardening and launch | P5-01 to P5-08 | ✅ Local docs, backup scripts, security notes and checklist done. Production deploy, hosted alerts and a full staging load run remain. |

---

## 2. Technology stack

| Layer | Choice |
| --- | --- |
| Monorepo | pnpm 10 workspaces |
| Web | Next.js 16 (App Router), React 19, Tailwind CSS 4, shadcn/ui-style components, TanStack Query, React Hook Form + Zod |
| API | NestJS 11 modular monolith, REST under `/api/v1`, Swagger at `/api/docs`, Socket.IO for live board, ticket, chat and notification updates |
| Database | PostgreSQL 17 with Prisma 6 |
| Cache, rate limits and jobs | Redis 7, BullMQ from Phase 2. Queues are skipped when `NODE_ENV=test`. |
| File storage | S3-compatible: SeaweedFS locally (ADR 009) |
| Email | SMTP via nodemailer 10; Mailpit catches all mail locally |
| Shared code | `@hey/shared-types` (API contract, permissions), `@hey/shared-validation` (Zod schemas used by both apps) |
| Tests | Jest + Supertest (API), Vitest (web and shared packages) |
| CI | GitHub Actions: verify, integration (real PostgreSQL and Redis), and audit jobs |
| Language | TypeScript, strict mode, everywhere |

Versions are pinned to proven major releases (ADR 013). Security fixes override that rule: nodemailer was moved to 10.x because every 7.x release has unpatched high-severity advisories.

Next.js rewrites do not proxy WebSockets. The browser Socket.IO client connects to `NEXT_PUBLIC_SOCKET_ORIGIN`, which defaults to `http://localhost:4000`.

---

## 3. Work completed

### Phase 0: Foundation (P0-01 to P0-18, all done)

- **Monorepo:** `apps/web`, `apps/api`, `packages/shared-types`, `packages/shared-validation`, `packages/config`. Shared TypeScript, ESLint and Prettier presets.
- **Local infrastructure:** Docker Compose with PostgreSQL, Redis, SeaweedFS (with automatic bucket creation) and Mailpit.
- **API foundation:**
  - Startup environment validation. Errors name the variable but never echo its value, and production-safety rules are enforced.
  - Structured pino logging with request IDs and secret redaction.
  - Response envelope `{ data, meta: { requestId, pagination? } }` and error envelope `{ error: { code, message, details, requestId } }`. Stack traces and database errors are never leaked.
  - Zod validation pipe and shared pagination, sorting and filtering schemas.
  - helmet security headers, CORS allowlist, 1 MB body limit, graceful shutdown.
  - Readiness and liveness health checks for PostgreSQL and Redis. Health also reports whether GitHub and AI are configured, without failing readiness when they are not.
- **Web foundation:**
  - Design tokens in light and dark themes, and accessible UI primitives.
  - Responsive app shell: sidebar in PRD 5.2 order, mobile drawer, skip link.
  - Standard screen states from PRD 5.5: loading, empty, error with retry, permission denied, not found.
  - Same-origin API proxy, so session cookies stay first-party.
  - Every PRD 5.2 section now has a live screen. Unbuilt leftovers still show an honest planned page instead of fake screens.
- **CI pipeline:** format, schema validation, lint, typecheck, unit tests and build. A second job applies migrations to an empty database, checks schema drift, seeds twice and runs end-to-end tests. A third job audits dependencies.
- **Documentation:** ADRs, architecture overview, authentication design, data model, API conventions, local development runbook, and Phase 5 operations notes.

### Phase 1, block 1: Authentication and accounts

| Task | Delivered |
| --- | --- |
| P1-01 | Tables for invitations, password reset tokens, notification preferences and the audit log |
| P1-02 | Argon2id password hashing (OWASP parameters, automatic rehash). Login, logout, server-side sessions. Only a SHA-256 hash of each session token is stored. |
| P1-03 | Forgot/reset password. Tokens are single-use, expire after 30 minutes, and only the newest one works. The response is always 202, so it never reveals whether an email exists. A reset signs the user out everywhere. |
| P1-04 | Invitation create (admin), re-send, accept and activate. Links expire after 7 days. |
| P1-05 | Your own device list and per-device sign-out. Admin "sign out all devices" for any employee. |
| P1-06 | Per-IP rate limits, stored in Redis with a memory fallback. Per-account backoff after 5 failures (30 s doubling up to 15 min; accounts are never permanently locked). Deactivated and invited accounts can't sign in. |
| P1-07 | HTTP-only, SameSite=Lax cookies. CSRF protection using a token bound to the session. Every route requires sign-in unless explicitly public. |
| P1-08 | Screens: sign in, forgot password, reset password, accept invitation. Sign-in required across the app, user menu with sign-out. Outside production, the login screen lists every account for quick sign-in. |
| P1-11 | End-to-end tests covering the PRD 4.1 acceptance criteria |

### Phase 1, blocks 2 and 3: Organization, people, roles and permissions

| Task | Delivered |
| --- | --- |
| P1-12 | Organization settings: name, timezone, locale, default working days and hours, date format |
| P1-13 | Departments: create, edit, deactivate, department head. Deactivating keeps employees' department history. |
| P1-14 | Teams: create and edit, lead, members, multi-team membership, weekly capacity in integer minutes |
| P1-15 | Employee profile: designation, department, manager (reporting loops prevented), timezone, working days and hours, employment type, joined date, skills |
| P1-16 | Admin screens for employees, invitations, departments, teams and organization settings |
| P1-17 | Permission catalogue (31 from the PRD plus 2 additions), the 10 default PRD roles, custom roles, role assignment |
| P1-18 | Permission check on every request. User and organization identity always come from the session, never from the request. |
| P1-21 | Roles & permissions screen with a permission matrix |
| P1-20, P1-22 | Organization-level guards and tests done. Project-level parts finished in block 4. |

**Security rules enforced by the API:**
- **No privilege escalation.** Nobody can grant a permission they don't hold, whether by assigning a role, inviting someone into a role, creating a role or editing a role.
- **Last Super Admin protected.** The last active Super Admin can't be removed or deactivated.
- **No self-deactivation.**
- **Deactivation takes effect immediately.** It revokes all sessions and pending invitations in the same transaction.
- **Tenant isolation.** Records from another organization return "not found". Every ID in a request body is validated against the caller's organization, and composite foreign keys enforce the same rule in PostgreSQL.
- **Audit.** Every administrative write is recorded in the audit log in the same transaction.

### Phase 1, blocks 4–6: Projects, tickets, dashboard

Projects have unique keys, membership with project-specific roles, components, milestones and an activity feed. Tickets use keys such as `HEY-101`, per-project workflows, comments with threaded replies, attachments, watchers, links, history and activity. Dashboard and My Work show assigned work, overdue items, sprint progress, team workload, recently viewed tickets, a worklog summary and a 30-day personal calendar.

Ticket numbering, role checks and ticket delete stay as implemented. Storyboard-only ideas such as `HY_001` keys, no-delete tickets, or anyone-can-assign were not applied.

### Phase 2: Scrum and collaboration

- Ranked backlog, sprint lifecycle, capacity, start, scope changes and complete.
- Scrum board with filters, swimlanes, WIP limits, keyboard Move, drag and drop, and Socket.IO refresh.
- Sprint reports: burndown, burnup, velocity, carryover and scope.
- Worklogs in integer minutes, one timer per user, abandoned-timer stop after 12 hours, timesheets and CSV.
- In-app notifications, queued email, preferences and unread badge.
- Chat channels of every type (DM, group, project public/private, team, announcement), threads, edits, deletes, pins, search and attachments.

### Phase 3: GitHub and automation

- Local GitHub install is allowed outside production when App credentials are missing.
- Repository mapping, signed webhooks with raw-body HMAC, duplicate-delivery ignore, and ticket branch/commit/PR links.
- Automation rules, dry-run, execution log and retries. A GitHub merge never auto-moves a ticket to Done.

### Phase 4: AI and analytics

- Server-side AI adapter. Drafts return 503 when `AI_API_KEY` is unset.
- Ticket description, subtask, acceptance-criteria and summary drafts. Ticket changes wait for confirmation.
- Organization, project, team and employee reports with CSV/PDF export. Performance views show raw metrics, not a single ranking.

### Phase 5: Local hardening

- Regression suite, security notes, local backup and restore scripts, health-probe load notes, monitoring notes, UAT, admin training notes and the PRD 13 release checklist.
- Production Dockerfiles, Nginx, hosted alerts and a full staging load/WebSocket/upload run stay outside this local workspace.

---

## 4. Database

Eight migrations, all applied locally:

| Migration | Contents |
| --- | --- |
| `20261223072106_init_foundation` | `organizations`, `users`, `user_sessions`, `system_settings` |
| `20261223074153_auth_accounts_audit` | `user_invitations`, `password_reset_tokens`, `user_notification_preferences`, `audit_logs` |
| `20261223082453_org_people_rbac` | `departments`, `teams`, `team_members`, `permissions`, `roles`, `role_permissions`, `user_roles`, organization settings columns, employee profile columns |
| `20261223093240_projects_membership` | `projects`, `project_members`, `project_teams`, `project_components`, `milestones`, `project_activity` |
| `20261223100505_workflows_tickets` | Workflow, ticket, comment, attachment, history and custom-field tables |
| `20261223105201_backlog_sprints` | Backlog rank, sprints, sprint membership, scope events and completion metrics |
| `20261223140000_phase2_to_4` | Worklogs, timers, notifications, chat, GitHub, automation, AI tables, and `workflow_statuses.wip_limit` |
| `20261223190000_ticket_views` | `ticket_views` for recently opened tickets |

There are 66 tables in total. Full table notes: [architecture/data-model.md](architecture/data-model.md).

Conventions:
- UUID keys, UTC `timestamptz`, snake_case names.
- `organization_id` on every tenant record, with composite tenant foreign keys.
- Integer minutes for all durations.
- Deactivation instead of hard deletes for people and departments.

---

## 5. API endpoints

All are under `/api/v1`. Full permission table: [architecture/authorization.md](architecture/authorization.md).

| Area | Endpoints |
| --- | --- |
| Health | `GET /health`, `GET /health/live` |
| Auth | `POST /auth/login`, `GET /auth/quick-login-users`, `POST /auth/quick-login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/accept-invitation`, `GET /auth/sessions`, `DELETE /auth/sessions/:id` |
| Users | `GET /users`, `POST /users/invitations`, `GET /users/:id`, `PATCH /users/:id`, `PATCH /users/:id/status`, `POST /users/:id/sessions/revoke`, `POST /users/:id/roles`, `DELETE /users/:id/roles/:roleId` |
| Roles | `GET /permissions`, `GET /roles`, `POST /roles`, `PATCH /roles/:id`, `PUT /roles/:id/permissions` |
| Departments | `GET /departments`, `POST /departments`, `PATCH /departments/:id` |
| Teams | `GET /teams`, `POST /teams`, `GET /teams/:id`, `PATCH /teams/:id`, `POST /teams/:id/members`, `DELETE /teams/:id/members/:userId` |
| Organization | `GET /organization`, `PATCH /organization` |
| Dashboard | `GET /dashboard`, `GET /my-work`, `GET /my-work/home` |
| Audit | `GET /audit-logs` |
| Projects | `GET /projects`, `POST /projects`, `GET /projects/:id`, `PATCH /projects/:id`, `POST /projects/:id/archive`, `POST /projects/:id/restore`, `GET /projects/:id/activity`, `POST /projects/:id/members`, `PATCH /projects/:id/members/:userId`, `DELETE /projects/:id/members/:userId`, `POST /projects/:id/teams`, `DELETE /projects/:id/teams/:teamId`, `POST /projects/:id/components`, `PATCH /projects/:id/components/:componentId`, `POST /projects/:id/milestones`, `PATCH /projects/:id/milestones/:milestoneId` |
| Workflows | `GET /projects/:id/workflow`, `POST /projects/:id/workflow/statuses`, `PATCH /projects/:id/workflow/statuses/:statusId`, `POST /projects/:id/workflow/statuses/:statusId/delete`, `POST /projects/:id/workflow/transitions`, `DELETE /projects/:id/workflow/transitions/:transitionId` |
| Tickets | `GET /projects/:id/tickets`, `POST /projects/:id/tickets`, `GET /projects/:id/labels`, `POST /projects/:id/labels`, `GET /tickets/:id`, `PATCH /tickets/:id`, `POST /tickets/:id/assign`, `POST /tickets/:id/transition`, `DELETE /tickets/:id`, `GET/POST /tickets/:id/comments`, `GET /tickets/:id/activity`, `GET /tickets/:id/history`, `POST /tickets/:id/labels`, `POST /tickets/:id/watchers`, `DELETE /tickets/:id/watchers/:userId`, `POST /tickets/:id/links`, `GET/POST /tickets/:id/attachments`, `GET /tickets/:id/attachments/:attachmentId` |
| Backlog, sprints and board | `GET /backlog`, `GET /sprints`, `GET /projects/:id/board`, `GET /projects/:id/backlog`, `POST /projects/:id/backlog/reorder`, `POST /projects/:id/backlog/move`, `GET /projects/:id/sprints`, `POST /projects/:id/sprints`, `GET /sprints/:id`, `GET /sprints/:id/report`, `PATCH /sprints/:id`, `POST /sprints/:id/start`, `POST /sprints/:id/complete`, `POST /sprints/:id/tickets`, `DELETE /sprints/:id/tickets/:ticketId`, `POST /sprints/:id/reorder` |
| Time | `GET /tickets/:id/worklogs`, `POST /worklogs`, `PATCH /worklogs/:id`, `POST /worklogs/:id/approve`, `GET /timers/current`, `POST /timers/start`, `POST /timers/stop`, `GET /timesheets`, `GET /timesheets.csv` |
| Notifications | `GET /notifications`, `GET /notifications/unread-count`, `GET /notifications/preferences`, `POST /notifications/preferences`, `POST /notifications/read-all`, `POST /notifications/:id/read` |
| Chat | `GET /chat/channels`, `POST /chat/channels`, `GET /chat/search`, `GET /chat/channels/:id/messages`, `POST /chat/channels/:id/messages`, `PATCH /chat/messages/:id`, `DELETE /chat/messages/:id`, `POST /chat/channels/:id/messages/:messageId/pin`, `POST /chat/messages/:id/attachments` |
| GitHub | `GET /integrations/github`, `GET /integrations/github/health`, `GET /integrations/github/install-url`, `POST /integrations/github/installations`, `POST /integrations/github/repositories`, `POST /integrations/github/webhook`, `GET /tickets/:id/github`, `POST /tickets/:id/github` |
| Automation | `GET /automation/rules`, `POST /automation/rules`, `PATCH /automation/rules/:id`, `POST /automation/rules/:id/test`, `GET /automation/executions` |
| AI | `GET /ai/status`, `GET /ai/conversations`, `GET /ai/conversations/:id`, `GET /ai/proposals`, `POST /ai/drafts`, `POST /ai/proposals/:id/decide` |
| Reports | `GET /reports/organization`, `GET /reports/projects/:id`, `GET /reports/teams/:id`, `GET /reports/employees/:id`, `GET /reports/export` |

Quick-login endpoints return 404 in production.

---

## 6. Screens

| Area | Screens |
| --- | --- |
| Auth | `/login`, `/forgot-password`, `/reset-password`, `/invite/[token]` |
| Main | `/dashboard`, `/my-work`, `/backlog`, `/sprints`, `/board`, `/time`, `/chat`, `/notifications`, `/ai`, `/automation`, `/analytics`, `/integrations`, `/employees`, `/employees/[id]`, `/teams`, `/teams/[id]`, `/projects`, `/projects/new`, `/projects/[key]`, `/projects/[key]/tickets`, `/projects/[key]/tickets/new`, `/projects/[key]/backlog`, `/projects/[key]/sprints`, `/projects/[key]/sprints/[sprintId]`, `/projects/[key]/board`, `/projects/[key]/issues/[ticketKey]`, `/projects/[key]/members`, `/projects/[key]/components`, `/projects/[key]/workflow`, `/projects/[key]/settings` |
| Administration | `/admin`, `/admin/users`, `/admin/users/[id]`, `/admin/roles`, `/admin/departments`, `/admin/teams`, `/admin/teams/[id]`, `/admin/settings`, `/admin/audit` |

Navigation and buttons are hidden when the user lacks permission. The API enforces access regardless.

---

## 7. Testing

Re-run on 23 December 2026, local Windows, Node 24:

| Suite | Tests | Covers |
| --- | --- | --- |
| API unit (Jest) | 45 | Env validation, error mapping, response envelope, request IDs, login backoff, tokens, session rules, audit redaction, file signatures, ticket key lookup, calendar dates, working-day capacity |
| Web unit (Vitest) | 28 | Navigation, API client, CSRF cookie, safe redirects, formatting |
| Shared packages (Vitest) | 32 | Pagination and validation schemas, role definitions, project keys, ticket schemas, dashboard queries, sprint schemas |
| **API end-to-end** (real PostgreSQL and Redis) | **83** | Health, auth, people, projects, tickets, dashboard, Scrum, collaboration, GitHub, automation, AI and reports |

**Totals:** 105 unit tests and 83 end-to-end tests, all passing. Lint, typecheck and format check are clean.

Notes:
- End-to-end tests run against a separate `hey_pm_test` database, so development data is never touched.
- Sign-in and sign-out, CSRF rejection, reset email delivered to Mailpit, admin screens visible to admins, and permission denied for a developer were checked through the web proxy.
- Ticket screens were checked in the browser as Demo Developer: list, create (`HEY-104`), comment, Backlog → To Do, and the workflow page.
- Dashboard, My Work and the audit log were checked in the browser: developer dashboard counts and lists, My Work tabs, ticket history timestamps, developer denied on `/admin/audit`, and admin audit search.
- Backlog and sprints were checked in the browser: admin ranked the HEY backlog, opened HEY Sprint 1 with capacity and HEY-102, and a developer could view the backlog without rank or move controls.
- Later screens were checked in the browser as Demo Admin: dashboard sprint progress and team workload (empty for admin, who is not on a team; HEY Sprint 1 is planned, not active), My Work worklog summary and recently viewed `HEY-101`, ticket comment reply, GitHub branch link, chat send and reply, and AI failing closed without a provider key.
- A Next.js hydration overlay still appears intermittently in local browser checks. Pages remain usable. The cause is not fully confirmed.

---

## 8. Decisions and deviations

| Item | Decision | Record |
| --- | --- | --- |
| Architecture | Modular monolith, cookie sessions, organization-scoped data, per-project workflows, transactional ticket numbers, and more | ADRs 001–014 |
| Local file storage | SeaweedFS instead of MinIO, because MinIO's images can no longer be pulled | ADR 009 |
| Dependency versions | Pin proven majors; security fixes take precedence (nodemailer 10, two transitive overrides) | ADR 013 |
| "Rotate sessions after privilege changes" (PRD 4.1) | Permissions are evaluated live on every request, so role changes apply instantly on all devices. Deactivation and password reset revoke sessions outright. | ADR 014 |
| Permission catalogue | Added `organization.manage` and `departments.manage`; no PRD permission covered those screens | [authorization.md](architecture/authorization.md) |
| PRD blank list items (4.4, 4.9) | Assumed to be @mentions | Implementation plan, section 8 |
| Auth screens in Phase 0 | Deferred to Phase 1, so we didn't ship a login form that couldn't sign anyone in | Implementation status |
| Realtime | Socket.IO with a Redis adapter outside tests. Dedicated Redis clients; the adapter is skipped when `NODE_ENV=test`. | ADR 006 |
| GitHub merge | May trigger configured automation; never auto-Done | P3-11 |
| AI without a key | Fail closed with 503 | ADR 008 |
| Prisma 7 | Not upgraded. Prisma 6 remains the pinned version until you approve a change. | ADR 013 |

---

## 9. How to run it

Prerequisites: Node 24, pnpm 10 and Docker Desktop.

```powershell
cd D:\Heyjinie\heyjinie_project_management
pnpm install          # first time only
pnpm infra:up         # PostgreSQL, Redis, SeaweedFS, Mailpit
pnpm db:deploy        # apply migrations
pnpm db:seed          # demo organization, roles, departments, teams, users
pnpm dev              # web on :3000, API on :4000
```

| URL | What |
| --- | --- |
| http://localhost:3000 | The app |
| http://localhost:8025 | Email inbox (Mailpit): reset and invitation emails |
| http://localhost:4000/api/docs | API documentation (Swagger) |
| http://localhost:4000/api/v1/health | Readiness, including GitHub and AI configured flags |

**Demo accounts (local only).** The password is `SEED_DEMO_PASSWORD` from `.env`, which defaults to `ChangeMe-dev-only-2026`.

| Account | Role |
| --- | --- |
| `admin@demo.heyjinie.local` | Super Admin |
| `pm@demo.heyjinie.local` | Project Manager |
| `dev@demo.heyjinie.local` | Developer |
| `qa@demo.heyjinie.local` | QA Engineer |
| `invited@demo.heyjinie.local` | Invited. The seed prints an activation link. |

Outside production, the login screen lists every account. Click an active user to sign in without a password.

The full guide, including troubleshooting, is in [operations/local-development.md](operations/local-development.md). Local backup, restore, monitoring, security review, UAT and the release checklist are under `docs/operations`.

---

## 10. Known limitations and open items

| Item | Plan |
| --- | --- |
| Nothing committed to git and no GitHub remote, so CI has never run on GitHub | Commit, push and confirm the first CI run (needs your go-ahead) |
| Profile self-editing and avatar upload (P1-09) | Optional Phase 1 leftover |
| Optional TOTP 2FA (P1-10) | Optional Phase 1 leftover |
| Bulk edit, saved filters, custom-field UI and ticket templates (P1-39 to P1-41) | Lower-priority Phase 1 leftovers; custom-field tables already exist |
| Organization logo upload | Needs a dedicated upload UI; file storage already exists |
| GitHub App credentials and `AI_API_KEY` are unset locally | Health reports both as not configured. AI drafts fail closed. Local GitHub install still works outside production. |
| Intermittent Next.js hydration overlay in local browser checks | Pages remain usable; cause not fully confirmed |
| Changing a default role's permissions in code affects only new organizations | By design, so admin customizations are kept; documented |
| Production Dockerfiles, Nginx, hosted alerts and a full staging load run | Outside this local workspace |
| Prisma 7 upgrade | Still waiting on your decision (ADR 013) |

---

## 11. Next plan

Phase 0–4 P0 work is in the local app. Phase 5 local hardening is documented. Remaining work is optional, deferred, or hosted.

### 11.1 Optional and deferred Phase 1 items

| Task | Work |
| --- | --- |
| P1-09 | Profile edit and avatar upload |
| P1-10 | Optional TOTP 2FA |
| P1-39 | Bulk edit and saved filters |
| P1-40 | Custom fields on tickets (tables exist; UI later) |
| P1-41 | Ticket templates |

### 11.2 Hosted launch, when you want it

| Item | Status |
| --- | --- |
| Commit and push, then confirm the first GitHub CI run | Waiting on your go-ahead |
| Staging then production deploy with health checks and rollback | Outside this local workspace |
| Hosted monitoring alerts | Documented locally; not configured on a host |
| Full staging load, WebSocket and upload tests | Local health probe only |

**Phase 1 exit criteria (PRD 12):**
- An admin manages employees and access. ✅ Done.
- Project managers create projects. ✅ Done.
- Employees create and update the tickets they're authorized for. ✅ Done.
- Ticket history and permission tests pass. ✅ Done.

**Later phase exit, local:**
- Sprint, board, time, chat and notifications work with permission checks. ✅ Done.
- GitHub webhooks verify signatures and ignore duplicates. Merge never auto-completes a ticket. ✅ Done.
- AI respects access and waits for confirmation. ✅ Done.
- Reports export with permission checks. ✅ Done.
- Local backup, restore, security notes and the release checklist exist. ✅ Done.
- Production monitoring and alerts. ⬜ Hosting environment.

---

## 12. Independent verification (23 December 2026)

I re-checked this report against the code and a fresh run of every quality gate.

**Quality gates, run from a clean build (shared `dist`, API `dist` and `.next` deleted first):**

| Check | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | Pass |
| Prisma schema validate | Pass |
| Format, lint, typecheck | Pass |
| Unit tests | Pass: 105 (API 45, web 28, shared-validation 26, shared-types 6) |
| Production build (web and API) | Pass |
| End-to-end tests (9 suites, real PostgreSQL and Redis) | Pass: 83 |
| Migration drift (8 migrations against the schema) | In sync |
| `pnpm audit --prod --audit-level high` | No known vulnerabilities |
| Schema size | 66 models (66 tables), 17 enums. Matches section 4. |

The counts in sections 1, 4 and 7 are accurate.

**Findings from the code review.** These are not fixed yet; they wait for your go-ahead.

| # | Severity | Finding | Suggested fix |
| --- | --- | --- | --- |
| 1 | High if any non-production server is reachable by others | **Quick login** (`GET /auth/quick-login-users`, `POST /auth/quick-login`) is disabled only when `NODE_ENV=production`. Any other environment, such as a shared dev or staging server with a different `NODE_ENV`, lets anyone sign in as any active user, including Super Admin, without a password. The user list also includes people from every organization, not just one. | Make it opt-in: `QUICK_LOGIN_ENABLED=true` (default false), rejected at startup in production, and limited to one organization. |
| 2 | Medium | **Manual GitHub install** (`POST /integrations/github/installations`) is blocked only when `NODE_ENV=production` **and** App credentials are configured. Without credentials it works in production too. Section 3 says "allowed outside production". | Block it in production whatever the configuration. |
| 3 | Medium (tenant isolation, ADR 003) | The same endpoint upserts by the globally unique GitHub `installationId` without checking `organizationId`. An admin in one organization could overwrite another organization's installation and attach repositories to it. There is only one organization today, so there is no practical exposure yet. | Reject when the existing installation belongs to a different organization, and add an e2e test. |
| 4 | Low | The intermittent Next.js hydration overlay (section 10) is still unexplained. | Investigate, likely date or locale rendering that differs between server and browser. |

None of these appear in sections 10 and 11, so they are listed here as additions.

**Update, same evening.**
- **Findings 2, 3 and 4 are fixed and tested**, and P1-09, P1-39 and P1-41 are built. Details are in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) under "Team tools and fixes".
- **Finding 1 (quick login) is left to you**, as agreed.
- **New totals:** 116 unit tests and 97 end-to-end tests, all passing.
- **Still open:** optional P1-10 (2FA) and P1-40 (custom-field screens).

---

## 13. Decisions needed from you

1. **Git stays local for now**, as requested. No commit or push until you ask.
2. **Prisma 7 upgrade timing.** Still not approved. The app stays on Prisma 6 (ADR 013).
3. **Optional leftovers.** P1-09, P1-10 and P1-39 to P1-41 stay open unless you ask for them.
4. **Production deploy** is still yours to schedule. Local backup, restore and health checks are documented under `docs/operations`.
