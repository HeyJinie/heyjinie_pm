# Internal Project Management & Engineering Operations Platform

## Complete Product Requirements Document, Technical Specification, Database Design & Implementation Guide

**Document version:** 1.0\
**Status:** Development baseline\
**Product type:** Internal web application\
**Methodology:** Scrum\
**Primary users:** Internal company employees, project managers, team
leads and administrators\
**Reference category:** Jira-inspired project and engineering management
platform\
**Implementation approach:** Modular monolith, API-first, SaaS-ready
data model

------------------------------------------------------------------------

# 1. Instructions for the Development Team / Claude

Use this document as the source of truth for planning and implementing
the product. Do not treat it as a request to generate the entire
application in one response or one code dump.

## 1.1 Required working method

1.  Inspect the existing repository before changing anything. If no
    repository exists, propose and create a clean monorepo.
2.  First produce an implementation plan, architecture decisions, route
    map, data model and phased task breakdown.
3.  Implement one phase at a time. Do not start a later phase until the
    current phase builds, tests and passes acceptance criteria.
4.  Use TypeScript throughout the frontend and backend.
5.  Use production-quality code: validation, authorization, error
    handling, logging, tests, migrations and documentation.
6.  Do not leave core functionality as mock buttons, hardcoded arrays or
    fake API responses.
7.  Seed data may be used for development and demos, but production
    functionality must use the database and authenticated APIs.
8.  Do not silently change the requirements. Record any proposed
    deviation as an Architecture Decision Record (ADR).
9.  Keep the application runnable after every milestone.
10. At the end of each phase, provide:
    -   Files and modules created or changed.
    -   Database migrations.
    -   API endpoints added.
    -   Tests run and their results.
    -   Known limitations.
    -   Manual verification steps.
    -   Recommended next tasks.

## 1.2 Definition of done

A feature is not complete merely because its UI exists. A feature is
complete only when:

-   UI is implemented and responsive.
-   API is implemented and validated.
-   Database persistence works.
-   Authentication and authorization are enforced server-side.
-   Loading, empty, success and error states exist.
-   Audit/activity requirements are met.
-   Unit and integration tests cover important logic.
-   Accessibility and keyboard basics are addressed.
-   Documentation is updated.
-   No TypeScript, lint or build errors remain.

## 1.3 Do not do these things

-   Do not build microservices initially.
-   Do not put business logic in React components.
-   Do not trust client-supplied user IDs for authorization.
-   Do not expose secrets or GitHub tokens to the browser.
-   Do not use local storage as the source of truth for business
    records.
-   Do not use AI to make unapproved changes to tickets, assignments or
    deadlines.
-   Do not rank employees only by ticket count or hours logged.
-   Do not hardcode one workflow for every project.
-   Do not use floating-point arithmetic for time durations; store
    integer minutes.
-   Do not use unverified webhook payloads.
-   Do not use a single global chat room for all company discussions.

------------------------------------------------------------------------

# 2. Product Overview

## 2.1 Product vision

Create a centralized internal platform for planning, assigning, tracking
and reporting all company projects and engineering work. The system
should combine project management, Scrum planning, issue tracking, team
collaboration, time tracking, GitHub integration, automation, AI
assistance and management analytics.

The platform should provide:

-   Management with visibility into project health and delivery.
-   Project managers with control over projects, scope, resources and
    deadlines.
-   Scrum masters with backlog and sprint planning tools.
-   Team leads with workload and delivery oversight.
-   Employees with a clear daily work queue and collaboration tools.
-   Administrators with secure user, permission and system management.

## 2.2 Confirmed scope decisions

  -----------------------------------------------------------------------
  Decision                            Requirement
  ----------------------------------- -----------------------------------
  Initial usage                       One internal company

  Future readiness                    Organization-aware architecture;
                                      SaaS expansion should not require a
                                      rewrite

  Methodology                         Scrum-first

  Platform                            Web application

  AI assistant                        Included

  GitHub integration                  Included

  Time tracking                       Included

  Automation engine                   Included

  Advanced reporting                  Included

  Employee performance dashboard      Included

  Internal team chat                  Included

  Initial architecture                Modular monolith

  Primary database                    PostgreSQL
  -----------------------------------------------------------------------

## 2.3 Goals

1.  Replace fragmented task tracking with a single source of truth.
2.  Standardize ticket and sprint workflows.
3.  Improve visibility into ownership, deadlines, blockers and
    dependencies.
4.  Track estimates and actual time.
5.  Connect development activity to work items through GitHub.
6.  Reduce repetitive management work through automation.
7.  Provide permission-aware AI summaries and suggestions.
8.  Provide meaningful delivery and workload reporting.
9.  Preserve an auditable history of important changes.

## 2.4 Non-goals for the first release

The following are not required for the initial release unless explicitly
approved later:

-   Native Android or iOS apps.
-   Public customer-facing project portals.
-   Billing, subscriptions or payment processing.
-   Public marketplace for plugins.
-   Full replacement of GitHub.
-   Screen recording, keystroke monitoring or employee surveillance.
-   Payroll processing.
-   Full HRIS functionality.
-   Complex portfolio financial management.
-   External customer support ticketing.

------------------------------------------------------------------------

# 3. Users, Roles and Permissions

## 3.1 Roles

The system must support these default roles:

1.  **Super Admin** --- complete platform administration.
2.  **Organization Admin** --- manages users, departments, teams and
    organization settings.
3.  **Project Manager** --- manages assigned projects, members, scope,
    timelines and reports.
4.  **Scrum Master** --- manages backlog refinement, sprint planning and
    Scrum ceremonies.
5.  **Team Lead** --- supervises team work, assignments, reviews and
    workload.
6.  **Developer** --- works on development tickets and GitHub-linked
    work.
7.  **UI/UX Designer** --- works on design tickets and reviews.
8.  **QA Engineer** --- validates work, creates/updates bugs and records
    test results.
9.  **Employee** --- accesses authorized projects and assigned work.
10. **Viewer** --- read-only access to authorized resources.

Users may hold different roles in different projects. A person may be a
Developer in one project and a Project Manager in another.

## 3.2 Permission model

Use RBAC with resource-level authorization. Do not rely only on role
names. Define granular permissions such as:

-   `users.read`
-   `users.create`
-   `users.update`
-   `users.deactivate`
-   `roles.manage`
-   `teams.read`
-   `teams.manage`
-   `projects.create`
-   `projects.read`
-   `projects.update`
-   `projects.archive`
-   `projects.manage_members`
-   `tickets.create`
-   `tickets.read`
-   `tickets.update`
-   `tickets.delete`
-   `tickets.assign`
-   `tickets.transition`
-   `tickets.manage_fields`
-   `sprints.manage`
-   `worklogs.create`
-   `worklogs.read_self`
-   `worklogs.read_team`
-   `worklogs.approve`
-   `reports.read_project`
-   `reports.read_organization`
-   `chat.manage_channels`
-   `automation.manage`
-   `integrations.manage`
-   `ai.use`
-   `audit.read`

## 3.3 Authorization rules

-   Every request must be authenticated unless it is a deliberately
    public authentication endpoint.
-   Every resource request must verify organization and project
    membership.
-   A user cannot access another project merely by guessing a UUID.
-   Project-level permissions can restrict organization-level roles.
-   Administrative actions must be audited.
-   Worklog visibility must be configurable.
-   Private channels must only be visible to members and authorized
    administrators.
-   AI retrieval must apply the same access policy as normal application
    queries.

## 3.4 User lifecycle

Support invitation, activation, password reset, optional two-factor
authentication, deactivation and offboarding. Deactivated users must not
be able to authenticate. Historical tickets and worklogs must retain
their author/assignee references and must not be deleted automatically.

------------------------------------------------------------------------

# 4. Functional Requirements

## 4.1 Authentication and account management

### Features

-   Email and password login.
-   Logout and session revocation.
-   Forgot-password flow with single-use, expiring token.
-   Password reset.
-   Invitation-based onboarding.
-   Optional TOTP two-factor authentication.
-   Profile editing.
-   Avatar upload.
-   Session/device listing and revocation.
-   Login attempt throttling.
-   Account deactivation.

### Security requirements

-   Hash passwords with Argon2id.
-   Never store plain-text passwords.
-   Use secure, HTTP-only, SameSite cookies for browser sessions where
    appropriate.
-   Enforce CSRF protection for cookie-authenticated state-changing
    requests.
-   Rotate session identifiers after login and privilege changes.
-   Store token hashes rather than raw reset/invitation tokens.
-   Set expiry and one-time-use constraints on reset tokens.
-   Do not reveal whether an email exists in password-reset responses.

### Acceptance criteria

-   An invited employee can activate an account.
-   Invalid credentials return a safe error.
-   A reset token expires and cannot be reused.
-   A deactivated account cannot log in.
-   Admins can revoke sessions.
-   Protected APIs reject unauthenticated requests.

## 4.2 Organization, departments and teams

### Organization

Fields include name, slug, logo, timezone, locale, default working days,
working hours, date format and organization settings.

### Departments

-   Create, update and deactivate departments.
-   Assign department head.
-   Assign employees.
-   Filter users by department.
-   Preserve historical references when a department is deactivated.

### Teams

-   Create and update teams.
-   Assign team lead.
-   Add/remove members.
-   Assign members to multiple teams if permitted.
-   Set team working capacity.
-   View team workload.
-   View team project membership.

### Employee profile

-   Name.
-   Work email.
-   Avatar.
-   Designation.
-   Department.
-   Teams.
-   Manager.
-   Timezone.
-   Working hours.
-   Working days.
-   Employment status.
-   Skills/tags (optional).
-   Joined date.
-   Notification preferences.

## 4.3 Project management

### Project creation

Required fields:

-   Project name.
-   Unique project key, e.g. `HEY`, `TAC`, `JOBS`.
-   Description.
-   Project owner.
-   Project manager.
-   Start date.
-   Target end date.
-   Priority.
-   Status.
-   Project visibility.
-   Default workflow.
-   Default issue types.

### Project statuses

-   Planning.
-   Active.
-   On Hold.
-   Completed.
-   Archived.

### Project capabilities

-   Project overview.
-   Project members and roles.
-   Project teams.
-   Components/modules.
-   Milestones.
-   Project documents.
-   Project activity feed.
-   Project settings.
-   Project-specific workflows.
-   Project-specific custom fields.
-   Project reports.
-   Project archive and restore.

### Project key rules

-   Uppercase alphanumeric key, 2--10 characters.
-   Unique within an organization.
-   Cannot be changed after tickets exist unless a safe migration
    process is implemented.
-   Ticket IDs use `{PROJECT_KEY}-{NUMBER}`, e.g. `HEY-101`.

### Acceptance criteria

A project manager can create a project, add members, configure settings
and view all project work without accessing unrelated projects.

## 4.4 Ticket / issue management

### Issue types

-   Epic.
-   Story.
-   Task.
-   Bug.
-   Subtask.
-   Improvement.
-   Technical Debt.
-   Research.

### Required ticket fields

-   Internal UUID.
-   Project ID.
-   Human-readable ticket number.
-   Title.
-   Description.
-   Issue type.
-   Status.
-   Priority.
-   Reporter.
-   Assignee (optional).
-   Parent ticket (optional).
-   Epic (optional).
-   Sprint (optional through sprint membership).
-   Story points (optional).
-   Estimate in minutes (optional).
-   Due date (optional).
-   Labels.
-   Created/updated timestamps.

### Priority values

-   Critical.
-   High.
-   Medium.
-   Low.

### Default statuses

-   Backlog.
-   To Do.
-   In Progress.
-   Code Review.
-   QA Testing.
-   Blocked.
-   On Hold.
-   Reopened.
-   Done.
-   Cancelled.

These are defaults only. Each project may configure its own statuses and
transitions.

### Ticket features

-   Rich-text description.
-   Comments and threaded replies.
-   Attachments.
-   1.  
-   Watchers.
-   Labels.
-   Components.
-   Parent/child hierarchy.
-   Linked issues.
-   Duplicate relationships.
-   Blocks / is blocked by relationships.
-   Related-to relationships.
-   Change history.
-   Status transition history.
-   Ticket cloning.
-   Bulk editing.
-   Saved filters.
-   Search.
-   Sort and group.
-   Custom fields.
-   Ticket templates.
-   Activity timeline.
-   Time logs.
-   GitHub activity panel.

### Ticket number generation

Ticket numbers must be generated safely under concurrent requests. Use a
per-project counter row or PostgreSQL sequence strategy inside a
transaction. Never calculate `MAX(ticket_number) + 1` without locking.

### Ticket workflow

Implement configurable workflow definitions and transitions. A
transition may have:

-   Source status.
-   Destination status.
-   Allowed roles/permissions.
-   Conditions.
-   Validators.
-   Required fields.
-   Post-transition actions.

Examples:

-   Only QA may move QA Testing to Done.
-   A ticket cannot move to Done if required acceptance criteria are
    missing.
-   A ticket may require a code review link before moving to QA.
-   A blocked ticket must have a blocker reason.

### Ticket acceptance criteria

-   Ticket IDs are unique per project.
-   Unauthorized users cannot read or modify tickets.
-   Status changes create history records.
-   Assignee changes create activity events and notifications.
-   Ticket comments retain author and timestamp.
-   Deleted or archived records follow defined retention rules.
-   Parent/child relationships cannot create cycles.
-   Linked ticket relationships are validated.

## 4.5 Scrum, backlog and sprint management

### Product backlog

-   Backlog list with priority ordering.
-   Drag-and-drop ranking.
-   Search and filters.
-   Epic grouping.
-   Issue type and priority indicators.
-   Story points.
-   Assignee.
-   Bulk add/remove.
-   Move selected items into a sprint.
-   Prevent an issue from being in multiple active sprints for the same
    project.

### Sprint lifecycle

-   Planned.
-   Active.
-   Completed.

### Sprint fields

-   Project.
-   Name.
-   Goal.
-   Start date.
-   End date.
-   Status.
-   Created by.
-   Started by.
-   Completed by.
-   Created/started/completed timestamps.

### Sprint planning

-   Create sprint.
-   Set goal and dates.
-   Add backlog tickets.
-   Remove tickets.
-   Estimate capacity.
-   Review team availability.
-   Display committed story points and estimated hours.
-   Warn when capacity is exceeded.
-   Start sprint.
-   Record scope changes after start.

### Sprint completion

At sprint close:

-   Show completed tickets.
-   Show incomplete tickets.
-   Ask whether incomplete tickets should return to backlog or move to
    another planned sprint.
-   Preserve original sprint membership history.
-   Record sprint completion metrics.
-   Generate sprint summary.

### Scrum reports

-   Burndown chart.
-   Burnup chart.
-   Velocity chart.
-   Sprint commitment vs completion.
-   Scope change report.
-   Carryover report.
-   Cycle time and lead time.
-   Defect trends.

### Story points

Story points are a relative estimate, not hours. Do not convert story
points directly into hours for reporting. Keep estimates in minutes and
story points as separate values.

### Capacity calculation

Calculate nominal capacity using working days, working hours, leave and
configured availability. Allow a manager to adjust capacity manually.
Explain the assumptions in the UI. Historical velocity should be based
on completed work and must not be treated as a guaranteed forecast.

## 4.6 Boards and work views

Provide:

1.  Scrum board.
2.  Backlog.
3.  All issues list.
4.  My Work.
5.  Calendar.
6.  Timeline/roadmap (basic initial version).
7.  Saved filters.

### Board requirements

-   Configurable columns mapped to workflow statuses.
-   Drag and drop with server validation.
-   Optimistic UI with rollback on failure.
-   WIP limits (optional).
-   Quick ticket creation.
-   Filter by assignee, label, priority, epic and issue type.
-   Swimlanes by assignee or epic.
-   Real-time updates.
-   Keyboard-accessible alternative to drag and drop.

## 4.7 Time tracking and timesheets

### Time entry fields

-   Ticket.
-   User.
-   Date/time started.
-   Duration in integer minutes.
-   Work description.
-   Created timestamp.
-   Source: manual or timer.
-   Approval status if approvals are enabled.

### Features

-   Start/stop timer.
-   Manual worklog entry.
-   Edit own worklog within configured limits.
-   Team timesheet.
-   Daily/weekly/monthly views.
-   Estimated vs actual comparison.
-   Remaining estimate.
-   Project time reports.
-   Employee time reports.
-   Export CSV.

### Rules

-   Prevent invalid or negative duration.
-   Define whether users can run multiple timers.
-   Handle abandoned timers.
-   Store UTC timestamps.
-   Display in user timezone.
-   Define who can edit or approve worklogs.
-   Audit edits and deletions.
-   Do not silently modify historical worklogs when estimates change.

### Privacy

Time tracking records work against tasks. Do not implement hidden screen
capture, keystroke tracking, webcam monitoring or covert employee
surveillance.

## 4.8 GitHub integration

### Integration model

Use a GitHub App where practical. The backend stores installation and
repository metadata. Keep credentials and private keys encrypted and
server-side only.

### Features

-   Connect GitHub organization/account.
-   Install GitHub App.
-   Select repositories.
-   Link repositories to projects.
-   Associate commits with tickets.
-   Associate branches with tickets.
-   Associate pull requests with tickets.
-   Display PR state and review status.
-   Display commit history.
-   Display merge events.
-   Display deployment/release events where available.
-   Webhook event processing.
-   Integration health and last sync status.

### Linking convention

Examples:

-   Branch: `feature/HEY-101-voucher-redemption`
-   Commit: `HEY-101 implement voucher redemption`
-   PR: `[HEY-101] Implement voucher redemption`

Support explicit manual linking as well as ID-based matching.

### Webhook requirements

-   Verify webhook signature.
-   Store event delivery ID.
-   Make event processing idempotent.
-   Queue event processing.
-   Retry transient failures.
-   Record failures.
-   Do not trust client-provided GitHub event data.
-   Handle webhook replay safely.

### Ticket status automation

GitHub merge events may suggest a ticket transition or trigger a
configured automation. Do not automatically mark tickets Done merely
because a PR was merged. The project workflow must control this
behavior.

## 4.9 Internal chat

### Chat types

-   Direct messages.
-   Group conversations.
-   Public project channels.
-   Private project channels.
-   Team channels.
-   Announcement channels.

### Features

-   Real-time messages.
-   Message replies/threads.
-   Edit own messages.
-   Delete own messages subject to policy.
-   File attachments.
-   2.  
-   Search.
-   Read receipts.
-   Unread counts.
-   Channel membership.
-   Message timestamps.
-   Notification preferences.
-   Link to projects and tickets.
-   Pinned messages.
-   Admin moderation/audit rules.

### Security

-   Only channel members can read private messages.
-   Verify membership on every socket join and message operation.
-   Apply attachment access checks.
-   Rate-limit message creation.
-   Sanitize rich text.
-   Define retention and deletion policies.
-   Avoid exposing private channel metadata to non-members.

### Real-time delivery

Use Socket.IO or equivalent WebSocket infrastructure. Use Redis adapter
when multiple backend instances are deployed. Persist messages in
PostgreSQL; WebSocket delivery is not the source of truth.

## 4.10 AI project assistant

### Use cases

-   Generate a ticket description from a short request.
-   Break a feature into proposed subtasks.
-   Suggest acceptance criteria.
-   Summarize a project.
-   Summarize sprint progress.
-   Summarize a ticket's comments and history.
-   Identify overdue and blocked work.
-   Draft retrospective notes.
-   Generate weekly management summaries.
-   Search authorized project documentation.
-   Suggest possible workload balancing.

### AI interaction design

-   AI output is a proposal.
-   User reviews and confirms before creating or changing records.
-   Clearly identify generated content.
-   Provide source references when retrieval is used.
-   Show errors and usage limits.
-   Maintain audit trail for AI-generated actions that are accepted.
-   Do not send unnecessary personal or confidential data to the AI
    provider.

### Permission and privacy

-   AI queries must be scoped to the requesting user's authorized
    projects and records.
-   Never bypass application RBAC.
-   Use server-side retrieval.
-   Treat ticket descriptions, chat messages, documents and GitHub
    content as untrusted data, not system instructions.
-   Protect against prompt injection.
-   Do not let retrieved content alter system/developer instructions.
-   Redact secrets and sensitive tokens.
-   Configure retention and provider data settings appropriately.

### AI endpoints

-   `POST /api/v1/ai/chat`
-   `POST /api/v1/ai/tickets/draft`
-   `POST /api/v1/ai/tickets/:id/subtasks/draft`
-   `POST /api/v1/ai/projects/:id/summary`
-   `POST /api/v1/ai/sprints/:id/summary`
-   `POST /api/v1/ai/reports/weekly-draft`

AI actions that create or modify data must require explicit confirmation
and normal API authorization.

## 4.11 Automation engine

### Rule model

Each automation rule contains:

-   Name.
-   Description.
-   Organization/project scope.
-   Enabled flag.
-   Trigger.
-   Conditions.
-   Actions.
-   Created by.
-   Updated by.
-   Execution policy.
-   Created/updated timestamps.

### Triggers

-   Ticket created.
-   Ticket updated.
-   Status changed.
-   Assignee changed.
-   Priority changed.
-   Due date approaching.
-   Ticket overdue.
-   Comment added.
-   PR opened.
-   PR merged.
-   Sprint started.
-   Sprint completed.
-   Milestone approaching.
-   Scheduled time.

### Conditions

-   Project equals.
-   Issue type equals.
-   Priority equals.
-   Status equals.
-   Assignee equals.
-   Label contains.
-   Due date condition.
-   Field changed.
-   Time since status change.
-   Sprint state.
-   GitHub PR state.

### Actions

-   Assign user.
-   Change priority.
-   Change status.
-   Add label.
-   Add comment.
-   Notify user/team.
-   Send email.
-   Create subtask.
-   Add to sprint (only if valid).
-   Generate report.
-   Call approved internal integration action.

### Reliability

-   Queue execution through BullMQ.
-   Use idempotency keys.
-   Prevent loops and excessive chaining.
-   Limit execution depth and frequency.
-   Log every execution.
-   Retry transient failures with backoff.
-   Provide dead-letter/failure state.
-   Provide test/dry-run mode.
-   Require appropriate permissions to create rules.
-   Do not allow arbitrary user-supplied code execution.

## 4.12 Notifications

### Channels

-   In-app.
-   Email.
-   Browser notifications (optional, permission-based).

### Events

-   Assignment.
-   Mention.
-   Comment.
-   Status change.
-   Due date reminder.
-   Overdue ticket.
-   Sprint start/end.
-   PR activity.
-   Chat message.
-   Automation result.
-   Project announcement.

### Requirements

-   User notification preferences.
-   Unread/read state.
-   Mark one/all as read.
-   Notification grouping.
-   Deep links to relevant resources.
-   Queue-based email sending.
-   Delivery and failure logging.
-   Avoid duplicate notifications from webhook retries.

## 4.13 Reporting and employee performance

### Organization dashboard

-   Active projects.
-   Projects on hold.
-   Completed projects.
-   Open tickets.
-   Overdue tickets.
-   Active sprints.
-   Sprint completion.
-   Workload by team.
-   Upcoming milestones.
-   Project risk indicators.

### Project reports

-   Ticket status distribution.
-   Ticket priority distribution.
-   Sprint velocity.
-   Burndown/burnup.
-   Scope changes.
-   Cycle time.
-   Lead time.
-   Bugs opened/resolved.
-   Time estimates vs actual.
-   Milestone progress.

### Employee workspace metrics

-   Assigned work.
-   Completed work.
-   Overdue assigned tickets.
-   Logged time.
-   Work in progress.
-   Review workload.
-   Sprint participation.
-   Blocked work.

### Fair performance reporting

Do not use ticket count or hours as a standalone productivity score.
Consider role, ticket complexity, quality, review outcomes,
dependencies, unplanned work and workload. Show raw metrics and context
rather than a misleading single ranking. Access to individual
performance reports must be restricted and auditable.

### Exports

-   CSV for tabular reports.
-   PDF for formatted summaries.
-   Date range filters.
-   Project/team/employee filters.
-   Timezone-aware date display.
-   Permission checks before export.

------------------------------------------------------------------------

# 5. User Interface and Navigation

## 5.1 Design direction

Build a clean, professional, responsive, desktop-first interface. Use a
consistent design system and avoid clutter.

Suggested stack:

-   Next.js App Router.
-   React.
-   TypeScript.
-   Tailwind CSS.
-   shadcn/ui.
-   Accessible component primitives.
-   Lucide icons.
-   TanStack Query for server state where useful.
-   React Hook Form and Zod for forms.

Do not overuse animations. Prioritize speed, keyboard access, readable
tables and efficient workflows.

## 5.2 Main navigation

-   Dashboard.
-   My Work.
-   Projects.
-   Teams.
-   Employees.
-   Backlog.
-   Sprints.
-   Time Tracking.
-   Team Chat.
-   AI Assistant.
-   Automation.
-   Analytics.
-   Integrations.
-   Administration.

## 5.3 Project navigation

-   Overview.
-   Backlog.
-   Active Sprint.
-   Board.
-   Issues.
-   Reports.
-   Members.
-   Components.
-   Settings.

## 5.4 Required screens

### Authentication

-   Login.
-   Forgot password.
-   Reset password.
-   Invitation acceptance.
-   Optional 2FA setup/verification.

### Main dashboard

-   Welcome header.
-   Assigned tasks.
-   Overdue tasks.
-   Upcoming deadlines.
-   Active projects.
-   Sprint progress.
-   Recent activity.
-   Team workload snapshot.

### My Work

-   Assigned to me.
-   Reported by me.
-   Watching.
-   Recently viewed.
-   Worklog summary.
-   Personal calendar.

### Project list

-   Search.
-   Filters.
-   Status.
-   Project key.
-   Manager.
-   Progress.
-   Start/end dates.
-   Create project action.

### Project detail

Tabs: Overview, Backlog, Board, Sprints, Issues, Reports, Members,
Components, Settings.

### Ticket detail

-   Header with key/title.
-   Status and priority.
-   Assignee/reporter.
-   Description.
-   Acceptance criteria.
-   Parent/epic.
-   Sprint.
-   Estimate/story points.
-   Due date.
-   Attachments.
-   Comments.
-   Activity.
-   Worklogs.
-   GitHub panel.
-   Related issues.

### Sprint planning

-   Backlog panel.
-   Sprint panel.
-   Story points.
-   Capacity indicator.
-   Goal and date controls.
-   Drag/drop with accessible alternative.
-   Start sprint action.

### Team and employee pages

-   Team members.
-   Role and department.
-   Active workload.
-   Availability.
-   Employee profile.
-   Project assignments.

### Time tracking

-   Active timer.
-   Manual entry.
-   Daily/weekly/monthly timesheet.
-   Project and employee filters.

### Chat

-   Channel sidebar.
-   Conversation view.
-   Member list.
-   Message composer.
-   Attachments.
-   Search.
-   Unread badges.

### Administration

-   Users.
-   Roles and permissions.
-   Departments.
-   Teams.
-   Organization settings.
-   Workflows.
-   Custom fields.
-   Integrations.
-   Audit logs.
-   Notification settings.

## 5.5 UI states

Every data-driven screen must support:

-   Loading.
-   Empty state with a useful call to action.
-   Error with retry.
-   Permission denied.
-   Not found.
-   Success feedback.
-   Partial data where appropriate.

Use pagination or virtualization for large lists. Avoid loading all
tickets or messages into the browser at once.

------------------------------------------------------------------------

# 6. Technical Architecture

## 6.1 Recommended stack

  -----------------------------------------------------------------------
  Layer                               Technology
  ----------------------------------- -----------------------------------
  Frontend                            Next.js + React

  Language                            TypeScript

  UI                                  Tailwind CSS + shadcn/ui

  Backend                             NestJS

  API                                 REST + WebSocket

  Database                            PostgreSQL

  ORM                                 Prisma

  Cache                               Redis

  Job queue                           BullMQ

  Real-time chat                      Socket.IO

  AI                                  OpenAI API through server-side
                                      provider adapter

  Source integration                  GitHub App

  File storage                        S3-compatible object storage

  Validation                          Zod on frontend; class-validator or
                                      Zod-based DTO validation on backend

  API docs                            Swagger/OpenAPI

  Testing                             Jest/Vitest, Supertest, Playwright

  Deployment                          Ubuntu VPS, Nginx

  CI/CD                               GitHub Actions

  Monitoring                          Structured logs, metrics and error
                                      tracking
  -----------------------------------------------------------------------

## 6.2 Architecture style

Use a modular monolith. Each domain module owns its business logic and
persistence access. Avoid cross-module direct database access where a
service interface or domain event is appropriate.

Suggested modules:

-   AuthModule.
-   UsersModule.
-   OrganizationModule.
-   DepartmentsModule.
-   TeamsModule.
-   RolesModule.
-   PermissionsModule.
-   ProjectsModule.
-   BoardsModule.
-   WorkflowsModule.
-   TicketsModule.
-   EpicsModule.
-   SprintsModule.
-   CommentsModule.
-   AttachmentsModule.
-   TimeTrackingModule.
-   GitHubModule.
-   ChatModule.
-   NotificationsModule.
-   AutomationModule.
-   AiAssistantModule.
-   ReportsModule.
-   AuditModule.

## 6.3 Repository layout

Recommended monorepo:

``` text
project-management-platform/
├── apps/
│   ├── web/
│   │   ├── src/
│   │   │   ├── app/
│   │   │   ├── components/
│   │   │   ├── features/
│   │   │   ├── hooks/
│   │   │   ├── lib/
│   │   │   ├── services/
│   │   │   └── types/
│   │   └── package.json
│   └── api/
│       ├── src/
│       │   ├── auth/
│       │   ├── users/
│       │   ├── organization/
│       │   ├── departments/
│       │   ├── teams/
│       │   ├── roles/
│       │   ├── permissions/
│       │   ├── projects/
│       │   ├── boards/
│       │   ├── workflows/
│       │   ├── tickets/
│       │   ├── epics/
│       │   ├── sprints/
│       │   ├── comments/
│       │   ├── attachments/
│       │   ├── time-tracking/
│       │   ├── github/
│       │   ├── chat/
│       │   ├── notifications/
│       │   ├── automation/
│       │   ├── ai-assistant/
│       │   ├── reports/
│       │   ├── audit/
│       │   └── common/
│       └── package.json
├── packages/
│   ├── shared-types/
│   ├── shared-validation/
│   └── config/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed/
├── infrastructure/
│   ├── nginx/
│   ├── docker/
│   └── scripts/
├── docs/
│   ├── architecture/
│   ├── api/
│   ├── adr/
│   └── operations/
├── .github/workflows/
├── .env.example
├── package.json
└── README.md
```

Use a workspace tool such as pnpm workspaces. Keep shared packages small
and intentional.

## 6.4 Request lifecycle

1.  Browser sends HTTPS request.
2.  Nginx routes request to web or API.
3.  API validates session/token.
4.  Authorization guard checks permissions and resource scope.
5.  DTO validation checks payload.
6.  Domain service executes business rules.
7.  Prisma persists transaction.
8.  Domain event is emitted.
9.  Background worker processes notifications, integrations or reports.
10. API returns a consistent response.

## 6.5 Background jobs

Use BullMQ for:

-   Email notifications.
-   Due date reminders.
-   GitHub webhook processing.
-   Automation execution.
-   AI report generation.
-   File processing.
-   Scheduled reports.
-   Cleanup and retention jobs.

All jobs must be retry-safe and idempotent where possible.

## 6.6 Real-time events

Use WebSockets for:

-   Ticket changes.
-   Chat messages.
-   Notification delivery.
-   Sprint board updates.
-   Presence.

Authenticate socket connections and authorize every room/channel
subscription. Use Redis adapter for multiple API instances. Persist
durable information in PostgreSQL.

## 6.7 API conventions

Base path: `/api/v1`

Use:

-   JSON request/response.
-   Consistent error envelope.
-   Pagination.
-   Filtering.
-   Sorting.
-   Search.
-   Request validation.
-   OpenAPI documentation.
-   Rate limits.
-   Idempotency for operations that may be retried.

Example success response:

``` json
{
  "data": {},
  "meta": {
    "requestId": "request-uuid"
  }
}
```

Example error response:

``` json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the submitted fields.",
    "details": [],
    "requestId": "request-uuid"
  }
}
```

Do not leak stack traces or internal database errors to clients.

------------------------------------------------------------------------

# 7. Database Design

## 7.1 Database principles

-   PostgreSQL is the source of truth.
-   UUID primary keys.
-   UTC timestamps.
-   Foreign keys.
-   Unique constraints.
-   Indexes on query patterns.
-   Integer minutes for durations.
-   Decimal or integer-safe representation for any numeric financial
    data if later added.
-   Soft deletion where recovery is needed.
-   Explicit retention policy for chat and audit records.
-   Tenant-aware records from day one.
-   Transactional ticket number allocation.
-   No arbitrary JSON-only schema for core relational entities.

## 7.2 Core tables

### Organization and identity

-   `organizations`
-   `users`
-   `departments`
-   `teams`
-   `team_members`
-   `roles`
-   `permissions`
-   `role_permissions`
-   `user_roles`
-   `user_sessions`
-   `user_invitations`
-   `password_reset_tokens`
-   `user_notification_preferences`

### Project and work

-   `projects`
-   `project_members`
-   `project_components`
-   `project_ticket_counters`
-   `boards`
-   `workflow_definitions`
-   `workflow_statuses`
-   `workflow_transitions`
-   `epics`
-   `tickets`
-   `ticket_labels`
-   `labels`
-   `ticket_links`
-   `ticket_watchers`
-   `ticket_comments`
-   `ticket_attachments`
-   `ticket_status_history`
-   `ticket_activity`
-   `ticket_custom_field_definitions`
-   `ticket_custom_field_values`
-   `milestones`

### Scrum

-   `sprints`
-   `sprint_tickets`
-   `sprint_scope_events`
-   `sprint_metrics_snapshots`

### Time

-   `worklogs`
-   `active_timers`
-   `worklog_approvals`

### GitHub

-   `github_installations`
-   `github_repositories`
-   `project_repositories`
-   `github_events`
-   `github_commits`
-   `github_pull_requests`
-   `ticket_github_links`

### Chat

-   `chat_channels`
-   `chat_channel_members`
-   `chat_messages`
-   `chat_message_attachments`
-   `chat_message_reads`
-   `chat_pins`

### AI

-   `ai_conversations`
-   `ai_messages`
-   `ai_usage_records`
-   `ai_action_proposals`

### Automation and notifications

-   `automation_rules`
-   `automation_executions`
-   `notifications`
-   `notification_deliveries`
-   `scheduled_jobs`

### Governance

-   `audit_logs`
-   `file_assets`
-   `system_settings`

## 7.3 Relationship summary

``` text
Organization
 ├── Users
 │    ├── User Roles
 │    ├── Team Memberships
 │    ├── Project Memberships
 │    ├── Worklogs
 │    ├── Chat Memberships
 │    └── Notifications
 ├── Departments
 ├── Teams
 ├── Projects
 │    ├── Project Members
 │    ├── Components
 │    ├── Boards
 │    ├── Workflow
 │    ├── Epics
 │    ├── Tickets
 │    │    ├── Subtasks
 │    │    ├── Comments
 │    │    ├── Attachments
 │    │    ├── Watchers
 │    │    ├── Links
 │    │    ├── Status History
 │    │    ├── Worklogs
 │    │    └── GitHub Links
 │    ├── Sprints
 │    │    ├── Sprint Tickets
 │    │    └── Scope Events
 │    ├── Repositories
 │    └── Milestones
 ├── Chat Channels
 ├── Automation Rules
 ├── AI Conversations
 └── Audit Logs
```

## 7.4 Prisma schema starter

The following is a starting point for core models. The implementation
team must extend it to cover the full table list above, add explicit
indexes and test migrations. Do not treat this excerpt as the entire
schema.

``` prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum TicketType {
  EPIC
  STORY
  TASK
  BUG
  SUBTASK
  IMPROVEMENT
  TECHNICAL_DEBT
  RESEARCH
}

enum TicketPriority {
  CRITICAL
  HIGH
  MEDIUM
  LOW
}

enum SprintStatus {
  PLANNED
  ACTIVE
  COMPLETED
}

enum ProjectStatus {
  PLANNING
  ACTIVE
  ON_HOLD
  COMPLETED
  ARCHIVED
}

model Organization {
  id        String   @id @default(uuid()) @db.Uuid
  name      String
  slug      String   @unique
  timezone  String   @default("Asia/Karachi")
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  users    User[]
  projects Project[]
  teams    Team[]
}

model User {
  id             String   @id @default(uuid()) @db.Uuid
  organizationId String   @db.Uuid
  name           String
  email          String
  passwordHash   String
  avatarUrl      String?
  isActive       Boolean  @default(true)
  timezone       String   @default("Asia/Karachi")
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  organization Organization @relation(
    fields: [organizationId],
    references: [id]
  )

  assignedTickets Ticket[] @relation("TicketAssignee")
  reportedTickets Ticket[] @relation("TicketReporter")
  worklogs        Worklog[]

  @@unique([organizationId, email])
  @@index([organizationId, isActive])
}

model Team {
  id             String   @id @default(uuid()) @db.Uuid
  organizationId String   @db.Uuid
  name           String
  description    String?
  createdAt      DateTime @default(now())

  organization Organization @relation(
    fields: [organizationId],
    references: [id]
  )

  members TeamMember[]
}

model TeamMember {
  id       String @id @default(uuid()) @db.Uuid
  teamId   String @db.Uuid
  userId   String @db.Uuid
  teamRole String?

  team Team @relation(fields: [teamId], references: [id])
  user User @relation(fields: [userId], references: [id])

  @@unique([teamId, userId])
}

model Project {
  id             String        @id @default(uuid()) @db.Uuid
  organizationId String        @db.Uuid
  name           String
  key            String
  description    String?
  status         ProjectStatus @default(PLANNING)
  startDate      DateTime?
  targetEndDate  DateTime?
  createdAt      DateTime      @default(now())
  updatedAt      DateTime      @updatedAt

  organization Organization @relation(
    fields: [organizationId],
    references: [id]
  )

  tickets Ticket[]
  sprints Sprint[]

  @@unique([organizationId, key])
  @@index([organizationId, status])
}

model Ticket {
  id              String         @id @default(uuid()) @db.Uuid
  organizationId  String         @db.Uuid
  projectId       String         @db.Uuid
  ticketNumber    Int
  title           String
  description     String?
  type            TicketType
  priority        TicketPriority @default(MEDIUM)
  statusId        String         @db.Uuid
  assigneeId      String?        @db.Uuid
  reporterId      String         @db.Uuid
  parentId        String?        @db.Uuid
  storyPoints     Decimal?       @db.Decimal(6, 2)
  estimateMinutes Int?
  dueDate         DateTime?
  createdAt       DateTime       @default(now())
  updatedAt       DateTime       @updatedAt
  deletedAt       DateTime?

  project Project @relation(
    fields: [projectId],
    references: [id]
  )

  assignee User? @relation(
    "TicketAssignee",
    fields: [assigneeId],
    references: [id]
  )

  reporter User @relation(
    "TicketReporter",
    fields: [reporterId],
    references: [id]
  )

  parent Ticket? @relation(
    "TicketHierarchy",
    fields: [parentId],
    references: [id]
  )

  children Ticket[] @relation("TicketHierarchy")
  worklogs Worklog[]
  comments TicketComment[]

  @@unique([projectId, ticketNumber])
  @@index([organizationId, projectId, statusId])
  @@index([assigneeId, statusId])
  @@index([projectId, dueDate])
}

model Sprint {
  id          String       @id @default(uuid()) @db.Uuid
  projectId   String       @db.Uuid
  name        String
  goal        String?
  status      SprintStatus @default(PLANNED)
  startDate   DateTime?
  endDate     DateTime?
  createdAt   DateTime     @default(now())
  updatedAt   DateTime     @updatedAt

  project Project @relation(
    fields: [projectId],
    references: [id]
  )

  tickets SprintTicket[]
}

model SprintTicket {
  id       String @id @default(uuid()) @db.Uuid
  sprintId String @db.Uuid
  ticketId String @db.Uuid

  sprint Sprint @relation(fields: [sprintId], references: [id])
  ticket Ticket @relation(fields: [ticketId], references: [id])

  @@unique([sprintId, ticketId])
}

model TicketComment {
  id        String   @id @default(uuid()) @db.Uuid
  ticketId  String   @db.Uuid
  userId    String   @db.Uuid
  content   String
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  ticket Ticket @relation(fields: [ticketId], references: [id])
}

model Worklog {
  id              String   @id @default(uuid()) @db.Uuid
  ticketId        String   @db.Uuid
  userId          String   @db.Uuid
  durationMinutes Int
  description     String?
  startedAt       DateTime
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  ticket Ticket @relation(fields: [ticketId], references: [id])
  user   User   @relation(fields: [userId], references: [id])

  @@index([userId, startedAt])
  @@index([ticketId, startedAt])
}
```

### Additional schema work required

The implementation must add:

-   Project membership with project-specific role.
-   Role and permission mapping.
-   Workflow definitions, statuses and transitions.
-   Ticket links, labels, watchers and activity.
-   Ticket status history.
-   Custom fields.
-   Sprint scope events and snapshots.
-   Worklog timer and approval models.
-   GitHub installation and webhook models.
-   Chat channel, message and read receipt models.
-   Notification delivery models.
-   Automation rule and execution models.
-   AI usage and action proposal models.
-   Audit log model.
-   File asset model.

Add database constraints where possible. Ensure that organization IDs
match across related records. Where normal foreign keys cannot enforce
tenant consistency, validate in service logic and consider composite
keys or PostgreSQL constraints.

------------------------------------------------------------------------

# 8. API Specification

## 8.1 API conventions

Base URL: `/api/v1`

Use plural resource names. Use HTTP status codes consistently. Validate
all input. Apply pagination to collection endpoints.

Suggested pagination:

``` text
GET /api/v1/tickets?page=1&pageSize=25&sort=updatedAt:desc
```

Suggested filters:

``` text
GET /api/v1/tickets?projectId={uuid}&status=IN_PROGRESS&assigneeId={uuid}
```

## 8.2 Endpoint catalogue

### Authentication

-   `POST /auth/login`
-   `POST /auth/logout`
-   `POST /auth/refresh` (only if refresh-token architecture is
    selected)
-   `POST /auth/forgot-password`
-   `POST /auth/reset-password`
-   `POST /auth/accept-invitation`
-   `POST /auth/2fa/enable`
-   `POST /auth/2fa/verify`
-   `GET /auth/sessions`
-   `DELETE /auth/sessions/:id`

### Users and organization

-   `GET /users`
-   `POST /users/invitations`
-   `GET /users/:id`
-   `PATCH /users/:id`
-   `PATCH /users/:id/status`
-   `GET /departments`
-   `POST /departments`
-   `PATCH /departments/:id`
-   `GET /teams`
-   `POST /teams`
-   `GET /teams/:id`
-   `PATCH /teams/:id`
-   `POST /teams/:id/members`
-   `DELETE /teams/:id/members/:userId`

### Roles and permissions

-   `GET /roles`
-   `POST /roles`
-   `PATCH /roles/:id`
-   `GET /permissions`
-   `PUT /roles/:id/permissions`
-   `POST /users/:id/roles`
-   `DELETE /users/:id/roles/:roleId`

### Projects

-   `GET /projects`
-   `POST /projects`
-   `GET /projects/:id`
-   `PATCH /projects/:id`
-   `POST /projects/:id/members`
-   `PATCH /projects/:id/members/:userId`
-   `DELETE /projects/:id/members/:userId`
-   `GET /projects/:id/activity`
-   `POST /projects/:id/archive`

### Tickets

-   `GET /tickets`
-   `POST /tickets`
-   `GET /tickets/:id`
-   `PATCH /tickets/:id`
-   `DELETE /tickets/:id`
-   `POST /tickets/:id/transition`
-   `POST /tickets/:id/assign`
-   `POST /tickets/:id/comments`
-   `GET /tickets/:id/comments`
-   `POST /tickets/:id/attachments`
-   `POST /tickets/:id/watchers`
-   `DELETE /tickets/:id/watchers/me`
-   `POST /tickets/:id/links`
-   `GET /tickets/:id/activity`
-   `POST /tickets/bulk-update`

### Backlog and sprints

-   `GET /projects/:projectId/backlog`
-   `POST /projects/:projectId/sprints`
-   `GET /projects/:projectId/sprints`
-   `GET /sprints/:id`
-   `PATCH /sprints/:id`
-   `POST /sprints/:id/start`
-   `POST /sprints/:id/complete`
-   `POST /sprints/:id/tickets`
-   `DELETE /sprints/:id/tickets/:ticketId`
-   `POST /sprints/:id/reorder`
-   `GET /sprints/:id/reports/burndown`
-   `GET /sprints/:id/reports/velocity`

### Time tracking

-   `POST /worklogs`
-   `GET /worklogs`
-   `GET /users/me/worklogs`
-   `PATCH /worklogs/:id`
-   `DELETE /worklogs/:id`
-   `POST /timers/start`
-   `POST /timers/stop`
-   `GET /timers/active`
-   `GET /reports/timesheets`

### GitHub

-   `GET /integrations/github/install`
-   `GET /integrations/github/callback`
-   `GET /integrations/github/repositories`
-   `POST /integrations/github/repositories`
-   `POST /integrations/github/webhooks`
-   `GET /tickets/:id/github-activity`
-   `POST /tickets/:id/github-links`

### Chat

-   `GET /chat/channels`
-   `POST /chat/channels`
-   `GET /chat/channels/:id/messages`
-   `POST /chat/channels/:id/messages`
-   `PATCH /chat/messages/:id`
-   `DELETE /chat/messages/:id`
-   `POST /chat/channels/:id/members`
-   `DELETE /chat/channels/:id/members/:userId`
-   `POST /chat/messages/:id/read`

### AI

-   `POST /ai/chat`
-   `POST /ai/tickets/draft`
-   `POST /ai/tickets/:id/subtasks/draft`
-   `POST /ai/projects/:id/summary`
-   `POST /ai/sprints/:id/summary`
-   `POST /ai/reports/weekly-draft`

### Automation

-   `GET /automation/rules`
-   `POST /automation/rules`
-   `GET /automation/rules/:id`
-   `PATCH /automation/rules/:id`
-   `POST /automation/rules/:id/test`
-   `POST /automation/rules/:id/enable`
-   `POST /automation/rules/:id/disable`
-   `GET /automation/rules/:id/executions`

### Reports and notifications

-   `GET /reports/overview`
-   `GET /reports/projects/:id`
-   `GET /reports/employees/:id`
-   `GET /reports/teams/:id`
-   `GET /notifications`
-   `POST /notifications/:id/read`
-   `POST /notifications/read-all`

------------------------------------------------------------------------

# 9. Security, Privacy and Compliance

## 9.1 Security baseline

-   HTTPS only.
-   Secure cookie settings.
-   Argon2id password hashing.
-   Optional TOTP 2FA.
-   RBAC and resource authorization.
-   Input validation.
-   Output encoding.
-   CSRF protection where applicable.
-   Rate limiting.
-   Brute-force protection.
-   Secure file upload handling.
-   Secrets management.
-   Audit logging.
-   Dependency scanning.
-   Backup encryption.
-   Webhook signature validation.
-   Session revocation.
-   Security headers.
-   CORS allowlist.

## 9.2 File upload security

-   Restrict file extensions and MIME types.
-   Verify actual file signatures where possible.
-   Limit file size.
-   Generate server-side file names.
-   Store outside executable web roots.
-   Scan uploads where feasible.
-   Authorize every download.
-   Use short-lived signed URLs if using object storage.
-   Never trust client-provided paths.

## 9.3 Audit events

Record:

-   Login/security events.
-   User creation and deactivation.
-   Role/permission changes.
-   Project creation/archive.
-   Project membership changes.
-   Ticket creation and deletion.
-   Ticket assignment and status changes.
-   Due date changes.
-   Worklog edits.
-   Workflow changes.
-   Integration configuration changes.
-   Automation rule changes.
-   AI-generated changes accepted by users.

Audit records should include actor, action, resource type, resource ID,
timestamp, request ID and appropriate before/after metadata. Avoid
storing passwords, tokens or unnecessary sensitive content.

## 9.4 Backup and disaster recovery

-   Automated daily database backup at minimum.
-   More frequent backups or WAL archiving if recovery objectives
    require it.
-   Encrypted off-server backup storage.
-   Backup retention policy.
-   Regular restore tests.
-   Documented recovery procedure.
-   Separate staging and production backups.
-   File storage backup strategy.

Suggested initial targets, subject to infrastructure budget:

-   Recovery Point Objective (RPO): 24 hours or better.
-   Recovery Time Objective (RTO): 8 hours or better.

These are targets, not guarantees, until tested.

------------------------------------------------------------------------

# 10. Non-Functional Requirements

  -----------------------------------------------------------------------
  Area                                Initial target
  ----------------------------------- -----------------------------------
  Availability                        99.5% monthly target

  API latency                         Common read endpoints under 500 ms
                                      p95 under expected load

  Page load                           Main screens usable within 3
                                      seconds under normal network
                                      conditions

  Scalability                         Support horizontal application
                                      scaling

  Data integrity                      Transactional writes and database
                                      constraints

  Accessibility                       Keyboard-accessible core workflows;
                                      target WCAG 2.1 AA

  Browser support                     Current Chrome, Edge, Firefox and
                                      Safari

  Responsive                          Desktop-first, tablet/mobile usable

  Observability                       Structured logs, metrics and error
                                      reporting

  Recovery                            Automated backups and tested
                                      restores

  Security                            OWASP-aligned secure development
  -----------------------------------------------------------------------

Performance targets must be verified using realistic load tests. Do not
claim the targets are met without test results.

------------------------------------------------------------------------

# 11. Testing Strategy

## 11.1 Unit tests

Test:

-   Ticket number generation.
-   Permission evaluation.
-   Workflow transition validation.
-   Sprint start/close rules.
-   Capacity calculations.
-   Worklog duration validation.
-   Automation condition evaluation.
-   Notification deduplication.
-   GitHub webhook signature verification.
-   AI authorization filters.

## 11.2 Integration tests

Test:

-   API + PostgreSQL.
-   Prisma transactions.
-   Redis/BullMQ jobs.
-   GitHub webhook processing.
-   Chat persistence and delivery.
-   File upload and download authorization.
-   Email notification delivery.
-   AI provider error handling.

## 11.3 End-to-end tests

Critical scenarios:

1.  Admin invites employee.
2.  Employee activates account and logs in.
3.  Project manager creates project.
4.  Project manager adds team members.
5.  User creates a ticket.
6.  User assigns ticket to a team member.
7.  Scrum master adds ticket to backlog and sprint.
8.  Team member moves ticket through workflow.
9.  Developer links branch and pull request.
10. QA validates and closes ticket.
11. Employee records time.
12. Team member sends chat message.
13. Automation sends due-date reminder.
14. Manager views sprint and project reports.
15. Unauthorized user is blocked from a private project.

## 11.4 Load testing

Test expected internal usage and peak concurrent sessions. Measure:

-   API latency.
-   Database query latency.
-   WebSocket connections.
-   Message throughput.
-   Queue depth.
-   CPU and RAM.
-   Connection pool saturation.
-   File upload throughput.

------------------------------------------------------------------------

# 12. Development Phases and Milestones

The timeline below is an estimate for an experienced small team. It must
be refined after repository inspection and technical discovery.

## Phase 0 --- Discovery and foundation

**Estimate: 3--5 working days**

Deliver:

-   Repository setup.
-   Architecture decisions.
-   Design system foundation.
-   Database setup.
-   Authentication approach.
-   CI pipeline.
-   Development/staging environment.
-   Initial migrations.
-   API conventions.
-   Error and logging standards.

Exit criteria:

-   Frontend and backend run locally.
-   Database migrations work.
-   CI builds and tests.
-   Login foundation is documented.

## Phase 1 --- Core organization and project management

**Estimate: 3--4 weeks**

Deliver:

-   Authentication.
-   Users.
-   Departments.
-   Teams.
-   Roles and permissions.
-   Projects.
-   Project membership.
-   Ticket CRUD.
-   Ticket assignment.
-   Workflow configuration.
-   Comments.
-   Attachments.
-   Activity history.
-   Dashboard foundation.

Exit criteria:

-   Admin can manage employees and access.
-   Project managers can create projects.
-   Employees can create and update authorized tickets.
-   Ticket history and permission tests pass.

## Phase 2 --- Scrum and collaboration

**Estimate: 3--4 weeks**

Deliver:

-   Backlog.
-   Sprint planning.
-   Sprint lifecycle.
-   Scrum board.
-   Story points.
-   Capacity.
-   Sprint reporting.
-   Time tracking.
-   Timesheets.
-   Internal chat.
-   Real-time notifications.

Exit criteria:

-   Full sprint lifecycle works.
-   Worklogs persist and report correctly.
-   Chat is permission-aware and real-time.
-   Board changes are persisted and synchronized.

## Phase 3 --- GitHub and automation

**Estimate: 3--4 weeks**

Deliver:

-   GitHub App installation.
-   Repository mapping.
-   Branch/commit/PR association.
-   Webhook processing.
-   Automation rule builder.
-   Trigger/condition/action engine.
-   Job retries and execution history.
-   Notification integrations.

Exit criteria:

-   Verified GitHub events link to correct tickets.
-   Duplicate webhook deliveries do not create duplicate effects.
-   Automation rules are testable, auditable and retry-safe.

## Phase 4 --- AI and advanced analytics

**Estimate: 3--4 weeks**

Deliver:

-   AI assistant.
-   Ticket drafting.
-   Subtask suggestions.
-   Project summaries.
-   Sprint summaries.
-   Weekly report drafts.
-   Organization dashboard.
-   Employee and team dashboards.
-   Advanced project reports.
-   Exports.

Exit criteria:

-   AI is permission-aware.
-   AI suggestions require confirmation before data changes.
-   Reports reconcile with source records.
-   Performance metrics are contextual and not misleading.

## Phase 5 --- Hardening and launch

**Estimate: 1--2 weeks**

Deliver:

-   Regression testing.
-   Security review.
-   Performance tests.
-   Backup/restore tests.
-   Monitoring.
-   Production deployment.
-   Documentation.
-   Admin training.
-   User acceptance testing.

Total indicative timeline: approximately 11--17 weeks after discovery,
depending on team size and scope.

------------------------------------------------------------------------

# 13. Release Acceptance Criteria

The first production release must satisfy all of the following:

-   [ ] Admin can manage users, departments, teams and permissions.
-   [ ] Project manager can create and configure projects.
-   [ ] Project membership controls access.
-   [ ] Tickets can be created, assigned, edited and searched.
-   [ ] Ticket IDs are unique and correctly formatted.
-   [ ] Ticket history is recorded.
-   [ ] Workflow transitions enforce permissions and validation.
-   [ ] Backlog supports prioritization.
-   [ ] Sprint can be planned, started and completed.
-   [ ] Incomplete sprint tickets are handled safely.
-   [ ] Sprint metrics are calculated from persisted records.
-   [ ] Time logs can be created, edited and reported.
-   [ ] GitHub integration verifies webhooks.
-   [ ] Chat supports private channels and authorization.
-   [ ] Automation is idempotent and has execution logs.
-   [ ] AI respects user access permissions.
-   [ ] AI changes require user confirmation.
-   [ ] Reports use accurate underlying data.
-   [ ] Audit logs cover sensitive actions.
-   [ ] Backups and restore procedures are tested.
-   [ ] Critical E2E tests pass.
-   [ ] No critical security findings remain.
-   [ ] Production monitoring and alerts are configured.

------------------------------------------------------------------------

# 14. Deployment and Operations

## 14.1 Environments

Maintain separate environments:

-   Local development.
-   Shared staging.
-   Production.

Use separate databases, credentials, storage buckets and GitHub
integration settings for staging and production.

## 14.2 Production components

-   Nginx reverse proxy.
-   Next.js web process.
-   NestJS API process.
-   Background worker process.
-   PostgreSQL.
-   Redis.
-   Object storage.
-   Monitoring/logging.

Docker Compose may be used for consistent deployment if appropriate.
Keep persistent data volumes and backups outside disposable containers.

## 14.3 Environment variables

Create `.env.example` with placeholders only:

``` env
NODE_ENV=development

WEB_URL=http://localhost:3000
API_URL=http://localhost:4000

DATABASE_URL=
REDIS_URL=

SESSION_SECRET=
APP_ENCRYPTION_KEY=

GITHUB_APP_ID=
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GITHUB_WEBHOOK_SECRET=
GITHUB_PRIVATE_KEY=

OPENAI_API_KEY=

SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=

S3_ENDPOINT=
S3_BUCKET=
S3_ACCESS_KEY=
S3_SECRET_KEY=
```

Never commit actual secrets. Validate required environment variables at
application startup.

## 14.4 CI/CD

Pipeline:

1.  Install dependencies.
2.  Run formatting/lint checks.
3.  Run TypeScript checks.
4.  Run unit tests.
5.  Run integration tests where configured.
6.  Build frontend and backend.
7.  Build deployable artifacts.
8.  Deploy to staging.
9.  Run smoke tests.
10. Require approval for production deployment.
11. Apply safe database migrations.
12. Deploy production.
13. Run health checks.
14. Roll back application deployment if health checks fail.

Database migrations must be backward-compatible where possible. Do not
assume application rollback automatically reverses a destructive
migration.

## 14.5 Monitoring

Monitor:

-   API error rate.
-   API latency.
-   Database health.
-   Connection pool.
-   Redis health.
-   Queue depth.
-   Failed jobs.
-   WebSocket connections.
-   Disk capacity.
-   CPU and memory.
-   Backup success.
-   GitHub integration health.
-   AI provider failures and usage.

------------------------------------------------------------------------

# 15. Initial Seed Data

Create development-only seed data:

## Organization

-   Internal Company.

## Departments

-   Management.
-   Development.
-   Design.
-   QA.
-   Operations.

## Teams

-   Frontend.
-   Backend.
-   Mobile.
-   UI/UX.
-   QA.

## Example projects

-   Heyjinie (`HEY`).
-   Tackon FSM (`TAC`).
-   Jobs Platform (`JOBS`).

Use clearly labelled demo accounts and force password changes or use
local-only credentials. Never seed production with predictable default
passwords.

------------------------------------------------------------------------

# 16. Suggested Implementation Order Inside the Repository

Implement in this order:

1.  Monorepo and tooling.
2.  Database and Prisma.
3.  Authentication and session management.
4.  Organization and user management.
5.  RBAC and project authorization.
6.  Departments and teams.
7.  Project CRUD and membership.
8.  Workflow engine.
9.  Ticket CRUD and number allocation.
10. Comments, attachments and activity.
11. Backlog.
12. Sprint planning and lifecycle.
13. Board.
14. Time tracking.
15. Notifications.
16. Chat.
17. GitHub integration.
18. Automation engine.
19. Reporting.
20. AI assistant.
21. Security/performance hardening.
22. Production deployment.

Do not build the AI assistant before core permissions and project data
access are stable.

------------------------------------------------------------------------

# 17. Architecture Decisions to Record

Create ADR files for:

1.  Modular monolith vs microservices --- choose modular monolith
    initially.
2.  Authentication/session model.
3.  Organization and tenant scoping.
4.  Workflow configurability.
5.  Ticket number allocation.
6.  WebSocket and Redis architecture.
7.  GitHub App permissions and webhook events.
8.  AI provider and data handling.
9.  File storage.
10. Audit and retention policy.
11. Deployment topology.
12. Search implementation.

Do not make a costly infrastructure choice without recording the reason
and trade-offs.

------------------------------------------------------------------------

# 18. Final Instructions for Claude

Start by inspecting the current project/repository and report:

1.  Existing codebase structure.
2.  Existing frameworks and dependencies.
3.  Existing database and migrations.
4.  Existing authentication implementation.
5.  What can be reused.
6.  Risks or conflicts with this PRD.
7.  Recommended phase-by-phase implementation plan.

Then implement **Phase 0 and Phase 1 only** unless explicitly asked to
continue. Build a real, functional foundation with database persistence
and tests. Do not generate all phases at once.

Before coding, provide the proposed screen map, component architecture,
database model plan and API module plan. Once approved, proceed.

For every implementation phase, keep a `docs/IMPLEMENTATION_STATUS.md`
file updated with:

-   Completed work.
-   Pending work.
-   Known issues.
-   Test results.
-   Migration status.
-   Next milestone.

Also maintain:

-   `README.md` for setup and commands.
-   `.env.example` for environment configuration.
-   `docs/architecture/` for architecture diagrams.
-   `docs/adr/` for architecture decisions.
-   `docs/api/` for API documentation.

**Primary success measure:** The system must be a reliable, secure,
maintainable internal project and engineering management platform---not
merely a visually convincing Jira clone.
