# Implementation Plan

**Product:** Internal Project Management & Engineering Operations Platform  
**Source of truth:** `internal_project_management_platform_PRD.md` v1.0  
**Plan status:** Approved. Phase 0 complete on 23 Dec 2026; see IMPLEMENTATION_STATUS.md.  
**Date:** 23 December 2026

This plan follows the PRD working method: inspect first, plan second, then implement one phase at a time. Coding starts only after this plan and task sheet are approved. After approval, work is limited to **Phase 0 and Phase 1** unless you explicitly ask to continue.

---

## 1. Repository inspection

| Check | Finding |
| --- | --- |
| Existing codebase | None. The workspace contains only the PRD. |
| Frameworks and dependencies | None. |
| Database and migrations | None. |
| Authentication | None. |
| Reusable assets | None. Greenfield build. |
| Conflicts with the PRD | None in code. Two PRD list items are incomplete and need a recorded assumption (see section 8). |

**Conclusion:** Create the monorepo described in PRD section 6.3. Nothing existing needs to be migrated or rewritten.

---

## 2. Working rules

1. TypeScript on frontend and backend.
2. Modular monolith, API-first, organization-aware data model.
3. PostgreSQL is the source of truth. No mock APIs or local-storage business records.
4. Server-side authentication and authorization on every protected request.
5. One phase at a time. A phase is done only when it builds, tests, and meets its exit criteria.
6. Any deviation from the PRD is recorded as an ADR before implementation.
7. The app stays runnable after every milestone.
8. AI, GitHub, automation, chat, and advanced analytics stay out of Phase 0–1.

---

## 3. Proposed architecture

### 3.1 Stack (from PRD, adopted as baseline)

| Layer | Choice |
| --- | --- |
| Monorepo | pnpm workspaces |
| Frontend | Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui |
| Backend | NestJS, REST `/api/v1`, later Socket.IO |
| Database | PostgreSQL + Prisma |
| Cache / jobs | Redis + BullMQ (jobs from Phase 2 onward; Redis available from Phase 0) |
| Files | S3-compatible storage (SeaweedFS locally, ADR 009) |
| Validation | Zod on web; class-validator or Zod DTOs on API |
| API docs | Swagger / OpenAPI |
| Tests | Jest or Vitest, Supertest, Playwright |
| Local runtime | Docker Compose for Postgres, Redis, SeaweedFS (S3; replaces MinIO, ADR 009) |

### 3.2 Proposed ADRs (to record in Phase 0)

| ADR | Proposed decision | Why |
| --- | --- | --- |
| 001 | Modular monolith | PRD forbids microservices initially. |
| 002 | HTTP-only cookie sessions, not browser JWTs | Matches PRD security baseline and CSRF model. |
| 003 | Organization ID on every tenant record from day one | SaaS-ready without a rewrite. First release is one company. |
| 004 | Per-project configurable workflows | PRD forbids one hardcoded workflow for every project. |
| 005 | Per-project ticket counter locked in a transaction | Prevents duplicate `HEY-101` IDs under concurrency. |
| 006 | Socket.IO with Redis adapter | Needed for chat, boards, and notifications in Phase 2. |
| 007 | GitHub App, server-side secrets only | PRD requirement. Phase 3. |
| 008 | Server-side AI adapter; proposals require confirmation | PRD forbids unapproved AI writes. Phase 4. |
| 009 | S3-compatible object storage with authorized downloads | Attachments and avatars. |
| 010 | Append-only audit log; no secrets in audit payloads | Governance and investigations. |
| 011 | Docker Compose locally; Nginx + separate web/API/worker in production | Matches deployment section. |
| 012 | PostgreSQL full-text search first | Enough for internal ticket/user search; revisit if needed. |

### 3.3 Repository layout

```text
heyjinie_project_management/
├── apps/web/                 Next.js
├── apps/api/                 NestJS modular monolith
├── packages/shared-types/
├── packages/shared-validation/
├── packages/config/
├── prisma/
├── infrastructure/docker/
├── docs/architecture|api|adr|operations/
├── .github/workflows/
├── .env.example
└── README.md
```

### 3.4 Backend modules

Phase 0–1: Auth, Users, Organization, Departments, Teams, Roles, Permissions, Projects, Workflows, Tickets, Comments, Attachments, Audit, common kernel.

Phase 2: Boards, Sprints, Time tracking, Chat, Notifications.

Phase 3: GitHub, Automation.

Phase 4: AI assistant, Reports.

---

## 4. Screen map

### Authentication
- `/login`
- `/forgot-password`
- `/reset-password`
- `/invite/[token]`
- `/2fa` (setup and challenge)

### Application shell
- `/dashboard`
- `/my-work`
- `/projects`
- `/projects/new`
- `/teams`
- `/employees`
- `/time`
- `/chat`
- `/ai`
- `/automation`
- `/analytics`
- `/integrations`
- `/admin/users`
- `/admin/roles`
- `/admin/departments`
- `/admin/teams`
- `/admin/settings`
- `/admin/workflows`
- `/admin/custom-fields`
- `/admin/audit`

### Project
- `/projects/[key]` Overview
- `/projects/[key]/backlog`
- `/projects/[key]/board`
- `/projects/[key]/sprints`
- `/projects/[key]/issues`
- `/projects/[key]/issues/[ticketKey]`
- `/projects/[key]/reports`
- `/projects/[key]/members`
- `/projects/[key]/components`
- `/projects/[key]/settings`

Phase 0 ships the shell and auth screens as placeholders that become real in Phase 1. Phase 1 ships auth, admin, projects, tickets, dashboard, and My Work. Later screens stay in the nav as unavailable until their phase.

---

## 5. Component architecture (web)

```text
app/                  routes and layouts
components/ui/        shadcn primitives
components/layout/    shell, sidebar, top bar
features/auth/
features/admin/
features/projects/
features/tickets/
features/dashboard/
features/scrum/       Phase 2
features/time/        Phase 2
features/chat/        Phase 2
features/github/      Phase 3
features/automation/  Phase 3
features/reports/     Phase 4
features/ai/          Phase 4
lib/                  API client, auth helpers, formatters
hooks/                query and UI hooks
```

Business rules stay in the API. React components render state and call typed services. TanStack Query owns server state. React Hook Form + Zod own forms.

Every data screen must handle loading, empty, error, permission denied, not found, and success.

---

## 6. Data model plan

UUID primary keys, UTC timestamps, foreign keys, organization scoping, integer minutes, soft delete where recovery is required.

### Phase 0
`organizations`, `users`, `user_sessions`, `system_settings`

### Phase 1
Identity and org: `departments`, `teams`, `team_members`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_invitations`, `password_reset_tokens`, `user_notification_preferences`

Projects and work: `projects`, `project_members`, `project_components`, `project_ticket_counters`, `workflow_definitions`, `workflow_statuses`, `workflow_transitions`, `tickets`, `labels`, `ticket_labels`, `ticket_links`, `ticket_watchers`, `ticket_comments`, `ticket_attachments`, `ticket_status_history`, `ticket_activity`, `milestones`, `file_assets`, `audit_logs`

Custom fields can land at the end of Phase 1 if ticket CRUD is stable; otherwise they move to the first week of Phase 2 and are recorded as a scoped follow-up.

### Phase 2
`boards`, `sprints`, `sprint_tickets`, `sprint_scope_events`, `sprint_metrics_snapshots`, `worklogs`, `active_timers`, `worklog_approvals`, `chat_channels`, `chat_channel_members`, `chat_messages`, `chat_message_attachments`, `chat_message_reads`, `chat_pins`, `notifications`, `notification_deliveries`

### Phase 3
`github_installations`, `github_repositories`, `project_repositories`, `github_events`, `github_commits`, `github_pull_requests`, `ticket_github_links`, `automation_rules`, `automation_executions`, `scheduled_jobs`

### Phase 4
`ai_conversations`, `ai_messages`, `ai_usage_records`, `ai_action_proposals`, plus report snapshot tables if query cost requires them.

The PRD Prisma excerpt is a starter only. The real schema must cover the full table list, indexes, and tenant consistency checks.

---

## 7. API module plan

Base path: `/api/v1`  
Success: `{ data, meta.requestId }`  
Error: `{ error: { code, message, details, requestId } }`

### Phase 0
- `GET /health`
- OpenAPI at `/api/docs`

### Phase 1
Auth, users, invitations, departments, teams, roles, permissions, projects, project members, workflows, tickets, comments, attachments, watchers, links, activity, audit.

### Phase 2
Backlog, sprints, boards, worklogs, timers, timesheets, chat, notifications.

### Phase 3
GitHub install/callback/repos/webhooks, ticket GitHub activity and links, automation rules and executions.

### Phase 4
AI draft/summary endpoints, organization/project/team/employee reports, CSV/PDF export.

Full endpoint catalogue is PRD section 8.2. Implementation will not invent extra public endpoints without recording why.

---

## 8. Assumptions and PRD gaps

These are proposed, not silent changes.

1. **Ticket mentions.** PRD section 4.4 lists a blank feature `1.` between attachments and watchers. Assumption: that item is **@mentions** in comments, because notifications later include mention events.
2. **Chat mentions.** PRD section 4.9 lists a blank feature `2.` Assumption: that item is also **@mentions**.
3. **2FA.** Optional TOTP is in scope for Phase 1 after core login works. If schedule pressure appears, it can move to Phase 5 hardening with an ADR.
4. **Custom fields and ticket templates.** Core ticket CRUD comes first. Custom fields are targeted for late Phase 1; templates can follow in Phase 2 if needed.
5. **Search.** Phase 1 uses PostgreSQL filters and full-text search. No Elasticsearch in the first release.
6. **First release tenant.** One organization is seeded. The schema remains organization-aware.
7. **Default timezone.** `Asia/Karachi`, matching the PRD starter schema.

If you want different assumptions, say so before Phase 0 starts.

---

## 9. Phased delivery

Estimates are from the PRD for a small experienced team. They will be refined after Phase 0.

| Phase | Estimate | Outcome |
| --- | --- | --- |
| 0 Foundation | 3–5 working days | Monorepo, DB, CI, both apps run locally |
| 1 Core PM | 3–4 weeks | Auth, org, RBAC, projects, tickets, dashboard |
| 2 Scrum and collaboration | 3–4 weeks | Backlog, sprints, board, time, chat, notifications |
| 3 GitHub and automation | 3–4 weeks | Verified webhooks, ticket linking, rule engine |
| 4 AI and analytics | 3–4 weeks | Permission-aware AI, reports, exports |
| 5 Hardening and launch | 1–2 weeks | Security, backups, monitoring, UAT, production |

**Total indicative timeline:** about 11–17 weeks after discovery.

### Phase 0 exit criteria
- Frontend and backend run locally.
- Migrations apply cleanly.
- CI builds and tests.
- Auth approach is documented.

### Phase 1 exit criteria
- Admin can manage employees and access.
- Project managers can create projects and add members.
- Employees can create and update authorized tickets.
- Ticket history and permission tests pass.

### Later phase gates
Do not start Phase 2 until Phase 1 exit criteria pass. Same rule for every later phase.

---

## 10. Seed data (development only)

- Organization: Internal Company
- Departments: Management, Development, Design, QA, Operations
- Teams: Frontend, Backend, Mobile, UI/UX, QA
- Projects: Heyjinie (`HEY`), Tackon FSM (`TAC`), Jobs Platform (`JOBS`)
- Demo accounts clearly labelled, local-only credentials, never used in production

---

## 11. Immediate next step after approval

1. Record ADRs 001–012.
2. Scaffold the pnpm monorepo, Docker Compose, Prisma, NestJS, and Next.js.
3. Add CI, env validation, API conventions, and local run docs.
4. Verify Phase 0 exit criteria.
5. Start Phase 1 in the PRD implementation order: auth, org, RBAC, departments/teams, projects, workflows, tickets, comments/attachments/activity, dashboard.

Phase 2 and later stay planned only until you ask to continue.

See `docs/TASKSHEET.md` for the full task breakdown.
