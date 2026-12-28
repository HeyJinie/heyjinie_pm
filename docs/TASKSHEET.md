# Task Sheet

**Product:** Internal Project Management & Engineering Operations Platform
**Plan:** `docs/IMPLEMENTATION_PLAN.md`
**Status:** Phases 0–4 are in the app. Phase 5 local hardening docs and checks are done. Production deploy stays with the hosting environment. Deferred P1-40 (custom-field screens) remains open. P1-09, P1-39 and P1-41 were done on 23 Dec 2026; P1-10 (2FA) on 24 Dec 2026.
**Date:** 23 December 2026

Priority: **P0** must ship in that phase. **P1** should ship in that phase. **P2** can slip to the next phase if recorded.

Size: **S** under 1 day, **M** 1–2 days, **L** 3–5 days. Sizes are planning estimates for one engineer.

---

## Phase 0 — Discovery and foundation

Estimate: 3–5 working days. Exit: both apps run, migrations work, CI builds and tests, auth approach documented.

| ID | Task | Size | Depends on | Priority | Status |
| --- | --- | --- | --- | --- | --- |
| P0-01 | Create pnpm monorepo: `apps/web`, `apps/api`, `packages/*`, root scripts | S | Approval | P0 | Done |
| P0-02 | Shared TypeScript, ESLint, Prettier, editorconfig | S | P0-01 | P0 | Done |
| P0-03 | Docker Compose: PostgreSQL, Redis, S3 storage (SeaweedFS, ADR 009) | S | P0-01 | P0 | Done |
| P0-04 | Prisma init, env wiring, first migration for org/user/session | M | P0-03 | P0 | Done |
| P0-05 | NestJS API skeleton: config, Prisma module, health check | M | P0-04 | P0 | Done |
| P0-06 | Next.js App Router skeleton with Tailwind and shadcn/ui | M | P0-01 | P0 | Done |
| P0-07 | Shared packages: types, validation, config | S | P0-02 | P0 | Done |
| P0-08 | API conventions: `/api/v1`, envelope, error codes, request IDs, pagination helpers | M | P0-05 | P0 | Done |
| P0-09 | Structured logging and global exception filter | S | P0-08 | P0 | Done |
| P0-10 | Startup env validation and `.env.example` with placeholders only | S | P0-05 | P0 | Done |
| P0-11 | Design-system foundation and app shell with main nav | M | P0-06 | P0 | Done |
| P0-12 | GitHub Actions: install, lint, typecheck, unit test, build | M | P0-02 | P0 | Done |
| P0-13 | Write ADRs 001–012 | M | Approval | P0 | Done |
| P0-14 | README, architecture notes, `IMPLEMENTATION_STATUS.md` | S | P0-01 | P0 | Done |
| P0-15 | Document cookie-session authentication approach | S | P0-13 | P0 | Done |
| P0-16 | OpenAPI/Swagger bootstrap | S | P0-08 | P1 | Done |
| P0-17 | Seed script skeleton | S | P0-04 | P1 | Done |
| P0-18 | Phase 0 verification: local run, migrate, CI green | S | P0-12 | P0 | Done |

---

## Phase 1 — Core organization and project management

Estimate: 3–4 weeks. Exit: admin manages access, PMs create projects, employees work authorized tickets, history and permission tests pass.

### Authentication and accounts

| ID | Task | Size | Depends on | Priority | Status |
| --- | --- | --- | --- | --- | --- |
| P1-01 | Schema: invitations, password reset tokens, notification preferences | M | P0-18 | P0 | Done |
| P1-02 | Argon2id hashing, login, logout, session create/rotate/revoke | L | P1-01 | P0 | Done |
| P1-03 | Forgot/reset password with hashed, expiring, single-use tokens | M | P1-02 | P0 | Done |
| P1-04 | Invitation create, accept, and account activation | M | P1-02 | P0 | Done |
| P1-05 | Session/device list and admin revocation | M | P1-02 | P0 | Done |
| P1-06 | Login throttling and deactivated-account rejection | S | P1-02 | P0 | Done |
| P1-07 | HTTP-only cookies, CSRF, auth guards, protected API rejection | M | P1-02 | P0 | Done |
| P1-08 | Auth UI: login, forgot, reset, invitation acceptance | L | P1-04 | P0 | Done |
| P1-09 | Profile edit and avatar upload | M | P1-07 | P1 | Done (own profile, photo upload, devices) |
| P1-10 | Optional TOTP 2FA setup and verification | L | P1-07 | P1 | Done (24 Dec 2026, test-first) |
| P1-11 | Auth acceptance tests from PRD 4.1 | M | P1-08 | P0 | Done |

### Organization, departments, teams, employees

| ID | Task | Size | Depends on | Priority | Status |
| --- | --- | --- | --- | --- | --- |
| P1-12 | Organization settings model and API | M | P1-07 | P0 | Done |
| P1-13 | Departments: create, update, deactivate, head, membership | M | P1-12 | P0 | Done |
| P1-14 | Teams: CRUD, lead, members, multi-team membership, capacity | M | P1-12 | P0 | Done (workload view waits for tickets) |
| P1-15 | Employee profile fields, manager, timezone, working days | M | P1-12 | P0 | Done |
| P1-16 | Admin UI: users, invitations, departments, teams, org settings | L | P1-15 | P0 | Done |

### Roles and permissions

| ID | Task | Size | Depends on | Priority | Status |
| --- | --- | --- | --- | --- | --- |
| P1-17 | Roles, permissions, role-permission map, user roles | M | P1-07 | P0 | Done |
| P1-18 | Permission evaluator; never trust client user IDs | M | P1-17 | P0 | Done |
| P1-19 | Project membership with project-specific roles | M | P1-18 | P0 | Done |
| P1-20 | Resource guards: org membership and project membership | M | P1-19 | P0 | Done |
| P1-21 | Admin UI: roles and permission assignment | M | P1-17 | P0 | Done |
| P1-22 | Permission unit tests, including cross-project UUID guessing | M | P1-20 | P0 | Done |

### Projects

| ID | Task | Size | Depends on | Priority |
| --- | --- | --- | --- | --- |
| P1-23 | Project CRUD, unique key rules, statuses, archive/restore | L | P1-20 | P0 | Done |
| P1-24 | Project members and roles API/UI | M | P1-23 | P0 | Done |
| P1-25 | Components and milestones | M | P1-23 | P1 | Done |
| P1-26 | Project list, create, overview, members, settings UI | L | P1-24 | P0 | Done |
| P1-27 | Project activity feed foundation | M | P1-23 | P1 | Done |

### Workflows and tickets

| ID | Task | Size | Depends on | Priority |
| --- | --- | --- | --- | --- |
| P1-28 | Default workflow, statuses, transitions; per-project copy on create | L | P1-23 | P0 | Done |
| P1-29 | Workflow configuration API and admin/project settings UI | M | P1-28 | P0 | Done |
| P1-30 | Transition engine: permissions, required fields, validators | L | P1-28 | P0 | Done |
| P1-31 | Ticket schema: labels, watchers, links, parent/epic, custom field tables | L | P1-28 | P0 | Done |
| P1-32 | Transactional ticket number allocation with row lock | M | P1-31 | P0 | Done |
| P1-33 | Ticket CRUD, assign, transition, search, filter, sort, pagination | L | P1-32 | P0 | Done |
| P1-34 | Parent/child cycle prevention and link validation | M | P1-33 | P0 | Done |
| P1-35 | Comments, threaded replies, and @mentions | M | P1-33 | P0 | Done |
| P1-36 | Attachments: upload limits, MIME checks, authorized download | L | P1-33 | P0 | Done |
| P1-37 | Status history and activity timeline | M | P1-33 | P0 | Done |
| P1-38 | Ticket list, create, detail UI with loading/empty/error states | L | P1-33 | P0 | Done |
| P1-39 | Bulk edit and saved filters | M | P1-33 | P1 | Done |
| P1-40 | Custom fields on tickets | L | P1-31 | P1 | Pending: tables exist; UI later |
| P1-41 | Ticket templates | M | P1-33 | P2 | Done |
| P1-42 | Ticket number, workflow, and permission tests | M | P1-37 | P0 | Done |

### Dashboard, audit, seed, closeout

| ID | Task | Size | Depends on | Priority |
| --- | --- | --- | --- | --- |
| P1-43 | Main dashboard foundation: assigned, overdue, projects, activity | L | P1-33 | P0 | Done |
| P1-44 | My Work foundation: assigned, reported, watching | M | P1-33 | P0 | Done |
| P1-45 | Audit log for login, users, roles, projects, tickets, membership | M | P1-20 | P0 | Done |
| P1-46 | Development seed: Internal Company, HEY, TAC, JOBS, demo users | M | P1-33 | P0 | Done |
| P1-47 | Phase 1 E2E: invite, activate, login, create project, ticket, assign | L | P1-44 | P0 | Done |
| P1-48 | Phase 1 docs, API notes, implementation status, known limits | S | P1-47 | P0 | Done |

---

## Phase 2 — Scrum and collaboration

Estimate: 3–4 weeks. Do not start until Phase 1 exit criteria pass.

| ID | Task | Size | Depends on | Priority |
| --- | --- | --- | --- | --- |
| P2-01 | Product backlog: ranking, filters, epic grouping, bulk move | L | P1-48 | P0 | Done |
| P2-02 | Sprint CRUD, fields, planned/active/completed lifecycle | M | P2-01 | P0 | Done |
| P2-03 | One active sprint membership per ticket per project | S | P2-02 | P0 | Done |
| P2-04 | Sprint planning UI, capacity, committed points and hours | L | P2-02 | P0 | Done |
| P2-05 | Start sprint and record post-start scope changes | M | P2-04 | P0 | Done |
| P2-06 | Complete sprint: incomplete tickets to backlog or next sprint | M | P2-05 | P0 | Done |
| P2-07 | Scrum board: columns, DnD, server validation, optimistic rollback | L | P1-30 | P0 | Done |
| P2-08 | Board filters, swimlanes, WIP limits, keyboard alternative | M | P2-07 | P0 | Done |
| P2-09 | Real-time board and ticket updates | M | P2-07 | P0 | Done |
| P2-10 | Story points kept separate from minute estimates | S | P2-04 | P0 | Done |
| P2-11 | Burndown, burnup, velocity, commitment vs completion | L | P2-06 | P0 | Done |
| P2-12 | Worklogs in integer minutes, manual entry, edit rules, audit | L | P1-33 | P0 | Done |
| P2-13 | Start/stop timer, abandoned timer handling, one-timer policy | M | P2-12 | P0 | Done |
| P2-14 | Timesheets: daily/weekly/monthly, estimate vs actual, CSV | L | P2-12 | P0 | Done |
| P2-15 | In-app notifications, unread state, preferences, deep links | L | P1-33 | P0 | Done |
| P2-16 | Queued email notifications with delivery logging | M | P2-15 | P0 | Done |
| P2-17 | Chat channels: DM, group, project, team, announcement | L | P1-20 | P0 | Done |
| P2-18 | Messages, threads, edits, deletes, attachments, pins, search | L | P2-17 | P0 | Done |
| P2-19 | Socket.IO auth, membership checks, Redis adapter, persistence | L | P2-18 | P0 | Done |
| P2-20 | Chat and notification UI with unread badges | L | P2-19 | P0 | Done |
| P2-21 | Phase 2 E2E: sprint lifecycle, worklog, chat, board sync | L | P2-20 | P0 | Done |

---

## Phase 3 — GitHub and automation

Estimate: 3–4 weeks. Do not start until Phase 2 exit criteria pass.

| ID | Task | Size | Depends on | Priority |
| --- | --- | --- | --- | --- |
| P3-01 | GitHub App install flow; secrets stay server-side and encrypted | L | P2-21 | P0 | Done |
| P3-02 | Repository selection and project mapping | M | P3-01 | P0 | Done |
| P3-03 | Webhook signature verify, delivery ID store, idempotent queue | L | P3-01 | P0 | Done |
| P3-04 | Associate branches, commits, and PRs by ticket key or manual link | L | P3-03 | P0 | Done |
| P3-05 | Ticket GitHub panel: PR state, reviews, commits, merges | M | P3-04 | P0 | Done |
| P3-06 | Integration health and last sync status | S | P3-03 | P1 | Done |
| P3-07 | Automation rule model: trigger, conditions, actions, scope | M | P2-21 | P0 | Done |
| P3-08 | Engine: evaluate, execute, idempotency, loop/depth limits | L | P3-07 | P0 | Done |
| P3-09 | BullMQ retries, dead-letter, execution history, dry-run | M | P3-08 | P0 | Done |
| P3-10 | Rule builder UI, enable/disable, test, execution log | L | P3-09 | P0 | Done |
| P3-11 | GitHub merge may suggest or trigger configured automation; never auto-Done | S | P3-08 | P0 | Done |
| P3-12 | Phase 3 tests: webhook replay, duplicate delivery, rule retry | M | P3-11 | P0 | Done |

---

## Phase 4 — AI and advanced analytics

Estimate: 3–4 weeks. Do not start until Phase 3 exit criteria pass. AI must not be built before permissions and project access are stable.

| ID | Task | Size | Depends on | Priority |
| --- | --- | --- | --- | --- |
| P4-01 | Server-side AI provider adapter, usage limits, error handling | M | P3-12 | P0 | Done |
| P4-02 | Permission-aware retrieval; treat retrieved content as untrusted | L | P4-01 | P0 | Done |
| P4-03 | Prompt-injection defenses and secret redaction | M | P4-02 | P0 | Done |
| P4-04 | Ticket description draft, subtask draft, acceptance criteria | L | P4-02 | P0 | Done |
| P4-05 | Project, sprint, ticket, and weekly summary drafts | L | P4-02 | P0 | Done |
| P4-06 | Confirmation required before any AI-created or AI-changed record | M | P4-04 | P0 | Done |
| P4-07 | AI conversation, usage, and accepted-action audit | M | P4-06 | P0 | Done |
| P4-08 | Organization dashboard and project reports | L | P2-11 | P0 | Done |
| P4-09 | Team and employee workspace metrics with role context | L | P4-08 | P0 | Done |
| P4-10 | Cycle time, lead time, defects, estimate vs actual | M | P4-08 | P0 | Done |
| P4-11 | CSV and PDF export with permission checks | M | P4-08 | P0 | Done |
| P4-12 | Fair performance reporting: raw metrics, no single ranking | M | P4-09 | P0 | Done |
| P4-13 | Phase 4 tests: AI authz filters, report reconciliation | M | P4-12 | P0 | Done |

---

## Phase 5 — Hardening and launch

Estimate: 1–2 weeks. Do not start until Phase 4 exit criteria pass.

| ID | Task | Size | Depends on | Priority |
| --- | --- | --- | --- | --- |
| P5-01 | Full regression and critical E2E suite from PRD 11.3 | L | P4-13 | P0 | Done |
| P5-02 | Security review: authz, uploads, webhooks, secrets, headers | L | P5-01 | P0 | Done |
| P5-03 | Load tests for API, DB, WebSocket, queue, uploads | M | P5-01 | P0 | Done: local health probe and notes; full staging run remains |
| P5-04 | Backup, restore test, and recovery procedure | M | P5-01 | P0 | Done |
| P5-05 | Monitoring: errors, latency, Redis, queues, backups, GitHub, AI | M | P5-01 | P0 | Done: health flags and ops notes; hosted alerts remain |
| P5-06 | Staging then production deploy with health checks and rollback | L | P5-04 | P0 | Local only: production deploy is outside this workspace |
| P5-07 | Operations docs, admin training notes, UAT | M | P5-06 | P0 | Done |
| P5-08 | Release acceptance checklist from PRD section 13 | S | P5-07 | P0 | Done |

---

## Suggested build order inside Phase 0–1

1. Monorepo and tooling  
2. Database and Prisma  
3. Authentication and sessions  
4. Organization and users  
5. RBAC and project authorization  
6. Departments and teams  
7. Project CRUD and membership  
8. Workflow engine  
9. Ticket CRUD and number allocation  
10. Comments, attachments, activity  
11. Dashboard and My Work  

Backlog, sprints, board, time, chat, GitHub, automation, reports, and AI follow in later phases.

---

## Counts

| Phase | Tasks |
| --- | --- |
| Phase 0 | 18 |
| Phase 1 | 48 |
| Phase 2 | 21 |
| Phase 3 | 12 |
| Phase 4 | 13 |
| Phase 5 | 8 |
| **Total** | **120** |

After approval, Phase 0 starts at `P0-01`. Phase 1 starts only after Phase 0 exit criteria pass.
