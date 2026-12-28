# Heyjinie PM: Progress Report

**Product:** Heyjinie PM, the internal project management and engineering operations platform
**Last updated:** 24 December 2026
**Repository:** https://github.com/HeyJinie/heyjinie_pm (branch `main`, last pushed commit `54299c4`; the 24 Dec work is not committed yet)
**Source of truth:** [`internal_project_management_platform_PRD.md`](../internal_project_management_platform_PRD.md) v1.0
**Related:** [Implementation plan](IMPLEMENTATION_PLAN.md) · [Task sheet](TASKSHEET.md) · [Implementation status](IMPLEMENTATION_STATUS.md) · [ADRs](adr/README.md) · [Gantt plan (Excel)](Heyjinie_PM_Plan_Gantt.xlsx) · [Tracker section (Excel)](Heyjinie_PM_Tracker_Section.xlsx)

---

## 1. At a glance

| | |
| --- | --- |
| **Where we are** | Phases 0–4 are built and running locally. Phase 5 is done for local use; production deployment is not. |
| **Tasks** | 118 of 120 done (98%). Open: custom-field screens (P1-40), production deploy (P5-06). |
| **Quality** | 147 unit tests and 122 end-to-end tests pass. Lint, typecheck, format, production build, migration drift check and dependency audit are all clean. |
| **Code** | On GitHub since 23 Dec 2026, and CI runs on every push. The 24 Dec work (quick-login fix, two-step sign-in) is saved locally but **not committed or pushed yet**. |
| **Runs locally** | Yes: web on http://localhost:3000, API on http://localhost:4000. See [section 9](#9-how-to-run-it). |
| **Quick login** | Now opt-in, limited to one organization and blocked in production (fixed 24 Dec, test-first). |
| **Two-step sign-in** | Built 24 Dec, test-first: authenticator app, recovery codes, admin reset. |

### Phases

| Phase | What it delivers | Status |
| --- | --- | --- |
| 0. Foundation | Monorepo, database, CI, app skeletons, conventions, docs | ✅ Done |
| 1. Core project management | Sign-in, people, roles and permissions, projects, tickets, dashboard | ✅ Done, except custom-field screens |
| 2. Scrum and collaboration | Backlog, sprints, Scrum board, time tracking, notifications, chat | ✅ Done |
| 3. GitHub and automation | GitHub linking, webhooks, automation rules | ✅ Done |
| 4. AI and analytics | AI drafting (with confirmation), reports, CSV/PDF export | ✅ Done |
| 5. Hardening and launch | Security review, backups, monitoring, UAT, release checklist | ◐ Done locally; production deploy remains |

### Latest work (24 December 2026)

Both changes were built test-first (TDD): the tests were written first, failed, and the code was then written until they passed.

| Change | What it means | Tests |
| --- | --- | --- |
| **Quick-login fix** | Password-less sign-in is now **off unless** `QUICK_LOGIN_ENABLED=true`. It needs `QUICK_LOGIN_ORGANIZATION`, lists and signs in only that organization's active users, and the API refuses to start with it on in production. This closes the last open finding from the 23 Dec review. | 6 config + 9 end-to-end |
| **Two-step sign-in (P1-10)** | Optional, per person, from **My profile**: scan a QR code with an authenticator app, confirm a 6-digit code, and save 10 one-time recovery codes. After that, sign-in asks for a code after the password. Codes work once, challenges expire in 5 minutes after 5 wrong tries, the secret is encrypted in the database, and admins can reset it for a lost phone. | 25 unit (incl. RFC 6238 test values) + 17 end-to-end |

Also checked live through the running app: set up, sign-in with a code, wrong code refused, admin reset.

---

## 2. What the platform does today

**Accounts and access**
- Sign-in, sign-out, forgot/reset password and email invitations.
- Optional two-step sign-in with an authenticator app (QR setup, recovery codes, admin reset).
- Session list with sign-out per device.
- Lockout after repeated failed logins.
- 10 default roles from the PRD, plus custom roles, built from 33 permissions.
- Project-specific roles: someone can be a Developer in one project and a PM in another.
- Nobody can grant a permission they don't hold themselves.
- At least one Super Admin must always remain.
- Every administrative action is audited, and there's an audit log viewer.

**People and organization**
- Employees, departments, teams (with leads and capacity) and organization settings.
- An employee directory and team pages.
- **My profile:** each person edits their own name, timezone, working hours and skills, uploads a photo, and manages their devices.

**Projects and tickets**
- Projects with unique keys (`HEY`, `TAC`, `JOBS`), members, components, milestones and an activity feed.
- A workflow per project (statuses and transitions) with rules.
- Tickets numbered like `HEY-101`, with comments and replies, @mentions, attachments, watchers, links, labels and a full history.
- **Ticket list:** search and filters, saved filters (private or shared), and **bulk edit** of up to 100 tickets.
- **Ticket templates** per project, picked on the New ticket page.

**Scrum and time**
- Ranked backlog and the full sprint lifecycle with capacity.
- Scrum board with drag and drop, keyboard moves, swimlanes, WIP limits and live updates.
- Burndown, burnup and velocity charts.
- Time tracking in whole minutes: timers, manual entries and timesheets with CSV export.

**Collaboration**
- In-app and email notifications with preferences.
- Chat: direct messages, groups, project and team channels, announcements, threads, pins, search and attachments.

**Integrations and intelligence**
- **GitHub:** repository-to-project mapping, signed webhooks (duplicate deliveries ignored), and branch, commit and PR links on tickets. A merge never closes a ticket automatically.
- **Automation:** rules with a dry run, an execution log and retries.
- **AI:** drafts of ticket descriptions, subtasks, acceptance criteria and summaries. Nothing changes without user confirmation, and AI is switched off until an API key is set.
- **Reports:** organization, project, team and employee reports with CSV/PDF export. Raw metrics only; no single ranking of people.

---

## 3. Technology

| Layer | Choice |
| --- | --- |
| Monorepo | pnpm 10 workspaces |
| Web | Next.js 16, React 19, Tailwind CSS 4, TanStack Query, React Hook Form + Zod |
| API | NestJS 11 modular monolith, REST under `/api/v1`, Swagger at `/api/docs`, Socket.IO for live updates |
| Database | PostgreSQL 17 with Prisma 6 |
| Jobs and cache | Redis 7, BullMQ |
| Files | S3-compatible storage; SeaweedFS locally |
| Email | SMTP via nodemailer 10; Mailpit catches all mail locally |
| Tests | Jest + Supertest (API), Vitest (web and shared packages) |
| CI | GitHub Actions: checks and build, database and end-to-end tests (with PostgreSQL, Redis and storage), dependency audit |

**Size:** 29 API modules, 21 controllers, about 166 endpoints, 47 web pages, 70 database tables, 10 migrations, and 14 decision records (ADRs).

---

## 4. Timeline of the work

| Date | Step | What happened |
| --- | --- | --- |
| 23 Dec | Plan | Read the PRD; wrote the implementation plan, task sheet (120 tasks) and 12 ADRs |
| 23 Dec | Phase 0 | Monorepo, Docker services, database, API and web foundations, CI, docs |
| 23 Dec | Phase 1 | Authentication, people and roles, projects, workflows, tickets, dashboard and My Work |
| 23 Dec | Phases 2–4 | Scrum, time, notifications, chat, GitHub, automation, AI, reports |
| 23 Dec | Phase 5 (local) | Security notes, backup and restore scripts, monitoring notes, UAT, admin training, release checklist |
| 23 Dec | Review | Full independent re-check of every quality gate. Found 3 security gaps and 1 UI issue. |
| 23 Dec | Fixes and team tools | Fixed the 2 GitHub gaps and the hydration warning. Built profile and photo, saved filters, bulk edit and ticket templates. |
| 23 Dec | Planning files | Gantt plan and team tracker section in Excel |
| 23 Dec | Git | First commit pushed to GitHub |
| 23 Dec | Report | This progress report rewritten as a single current summary |
| 24 Dec | Quick-login fix (TDD) | Tests written first, then quick login made opt-in, single-organization and impossible in production |
| 24 Dec | Two-step sign-in (TDD) | Tests written first, then 2FA built: API, sign-in step, My profile card, admin reset; checked live |

---

## 5. Database

| Migration | Adds |
| --- | --- |
| `init_foundation` | Organizations, users, sessions, settings |
| `auth_accounts_audit` | Invitations, password resets, notification preferences, audit log |
| `org_people_rbac` | Departments, teams, roles, permissions, employee profile fields |
| `projects_membership` | Projects, members, linked teams, components, milestones, activity |
| `workflows_tickets` | Workflows, tickets, comments, attachments, history, custom-field tables |
| `backlog_sprints` | Backlog ranking, sprints, scope changes, sprint metrics |
| `phase2_to_4` | Time, notifications, chat, GitHub, automation, AI, WIP limits |
| `ticket_views` | Recently viewed tickets |
| `profile_filters_templates` | Profile photos, saved filters, ticket templates |
| `two_factor` | Two-step sign-in fields, recovery codes, sign-in challenges |

Rules throughout:
- Every record belongs to an organization, and the database itself blocks links between organizations.
- Durations are stored as whole minutes.
- People and departments are deactivated rather than deleted, so history stays intact.

---

## 6. Security

**Built in:**
- **Passwords:** hashed with Argon2id.
- **Two-step sign-in (optional):** TOTP codes from an authenticator app; secrets encrypted (AES-256-GCM), recovery codes hashed, each code usable once.
- **Quick login:** a local testing shortcut that is off by default and cannot be switched on in production.
- **Sessions:** stored on the server in an HTTP-only cookie, with CSRF protection on every change.
- **Access:** sign-in is required everywhere by default, and permissions are checked on every request.
- **Isolation:** guessing another project's or organization's IDs returns "not found".
- **Uploads:** checked by size, type and actual file contents, and downloads go through short-lived signed links.
- **Logging:** the audit log and server logs never store passwords, tokens or secrets.

**From the 23 Dec review:**

| Finding | Status |
| --- | --- |
| Quick login works whenever `NODE_ENV` isn't `production` | ✅ Fixed 24 Dec: opt-in flag, one organization, refused in production (TDD) |
| Manual GitHub install allowed in production without credentials | ✅ Fixed and tested |
| One organization could take over another's GitHub installation | ✅ Fixed and tested |
| Intermittent hydration warning in the browser | ✅ Three likely causes fixed (watch for recurrence) |

---

## 7. Testing

| Suite | Tests |
| --- | --- |
| API unit (Jest) | 80 |
| Web unit (Vitest) | 35 |
| Shared packages (Vitest) | 32 |
| **API end-to-end** (real PostgreSQL, Redis and storage), 12 suites | **122** |

**Totals:** 147 unit tests and 122 end-to-end tests, all passing on 24 Dec 2026.

- **Test database:** end-to-end tests use their own `hey_pm_test` database and never touch development data.
- **Manual checks:** the main screens were checked through the running app as different roles: admin, PM and developer.
- **Test-first (TDD) specs:** `apps/api/src/config/env.spec.ts` and `apps/api/test/quick-login.e2e-spec.ts` (quick login), and `apps/api/src/auth/two-factor.spec.ts` and `apps/api/test/two-factor.e2e-spec.ts` (two-step sign-in).
- **Not yet seen in a browser:** the 2FA screens (QR code, code entry) were tested through the API only. Please try them once.

---

## 8. Open items

### 8.1 Must do before shared use

| Item | Owner |
| --- | --- |
| Commit and push the 24 Dec work (quick-login fix, two-step sign-in) | Moeed to approve; Claude can do it |
| Watch the first GitHub Actions run and fix anything that fails | Team, with Claude |
| Try the 2FA screens once in a browser (My profile → Set up, then sign in again) | Team |
| Confirm the GitHub repository is private | Moeed |

### 8.2 Before production

| Item | Notes |
| --- | --- |
| Hosting (free): Vercel (web) + Vercel (API, serverless) + Neon (PostgreSQL) + Upstash (Redis), auto-deploy on push to `main` | Web app live on Vercel. API runs as Vercel functions (`apps/api/vercel.json`): live updates by polling every 10 s, background jobs inline. Guide: [deploy-vercel-only.md](operations/deploy-vercel-only.md); a server alternative (Render) is in [deploy-vercel-render.md](operations/deploy-vercel-render.md). First admin created on Neon via `pnpm admin:bootstrap`. |
| Staging, then production deploy with health checks and rollback | P5-06 |
| Staging load test (API, WebSockets, uploads) and hosted alerts | Local probe and notes only so far |
| GitHub App credentials and `AI_API_KEY` | Not set; GitHub and AI work in limited mode until they are |

### 8.3 Optional features

| Task | What |
| --- | --- |
| P1-40 | Custom-field screens (the tables already exist) |
| — | Organization logo upload |

### 8.4 Decisions waiting

- **Prisma 7 upgrade:** not approved yet; staying on Prisma 6 (ADR 013).
- **One-click Gantt refresh:** `pnpm plan:gantt` would rebuild the Excel plan, but it needs ExcelJS added to the project.

---

## 9. How to run it

Prerequisites: Node 24, pnpm 10 and Docker Desktop.

```powershell
git clone https://github.com/HeyJinie/heyjinie_pm.git
cd heyjinie_pm
copy .env.example .env   # then set SESSION_SECRET (quick login stays off unless you set QUICK_LOGIN_ENABLED)
pnpm install
pnpm infra:up            # PostgreSQL, Redis, storage, Mailpit
pnpm db:deploy           # apply migrations
pnpm db:seed             # demo company, roles, projects, users
pnpm dev                 # web :3000, API :4000
```

| URL | What |
| --- | --- |
| http://localhost:3000 | The app |
| http://localhost:8025 | Email inbox (Mailpit) |
| http://localhost:4000/api/docs | API documentation |

**Demo accounts (local only).** The password is `SEED_DEMO_PASSWORD` from `.env`.

| Account | Role |
| --- | --- |
| `admin@demo.heyjinie.local` | Super Admin |
| `pm@demo.heyjinie.local` | Project Manager |
| `dev@demo.heyjinie.local` | Developer |
| `qa@demo.heyjinie.local` | QA Engineer |

For one-click sign-in during local testing, set `QUICK_LOGIN_ENABLED=true` and `QUICK_LOGIN_ORGANIZATION=internal-company` in `.env` (never in production; the API refuses to start).

The full guide is in [operations/local-development.md](operations/local-development.md).

---

## 10. Key decisions (ADRs)

| ADR | Decision |
| --- | --- |
| 001–005 | Modular monolith; cookie sessions; organization-scoped data; per-project workflows; locked ticket numbering |
| 006–008 | Socket.IO for live updates; GitHub App with server-side secrets; AI changes need confirmation |
| 009 | SeaweedFS for local file storage (MinIO images can no longer be pulled) |
| 010–012 | Append-only audit log; Docker locally and Nginx in production; PostgreSQL search first |
| 013 | Pin proven library versions; security fixes come first (nodemailer 10) |
| 014 | Permissions are checked live on every request, so role changes apply instantly |

Full list: [docs/adr](adr/README.md).

---

## 11. Next steps (recommended order)

1. Commit and push the 24 Dec work, then check the CI run on GitHub.
2. Team testing locally (including the new 2FA screens), using the [UAT checklist](operations/uat.md); fix what it finds.
3. Production packaging: Dockerfiles, Nginx, deploy script and a staging environment.
4. Optional features (custom fields, logo) as the team needs them.
