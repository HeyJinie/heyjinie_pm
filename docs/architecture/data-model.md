# Data model

Schema: [`prisma/schema.prisma`](../../prisma/schema.prisma). Rules: PRD 7.1, ADR 003, ADR 005.

## Conventions

- UUID primary keys (`@db.Uuid`), all timestamps `timestamptz(3)` in UTC.
- snake_case table and column names via `@@map` and `@map`. Prisma models are PascalCase.
- Every tenant-owned table has `organization_id`. Child tables use composite foreign keys `(organization_id, parent_id)` where practical, so cross-tenant links are impossible at the database level.
- Durations are integer minutes. Story points are `Decimal(6,2)`. No floats for business quantities.
- `deleted_at` for soft delete where recovery is needed.
- `Json` only for genuinely schemaless values, such as settings validated per key and audit before/after snapshots. Never for core relational entities.

## Phase 0 tables

| Table | Purpose | Notable constraints |
| --- | --- | --- |
| `organizations` | Tenant root | `slug` unique |
| `users` | Employees | `(organization_id, email)` unique; `(organization_id, id)` unique for composite foreign keys; `status` is `INVITED`, `ACTIVE` or `DEACTIVATED`; `password_hash` is null until an invitation is accepted |
| `user_sessions` | Server-side sessions (ADR 002) | `token_hash` unique; composite foreign key to users, cascading on delete |
| `system_settings` | Per-organization settings | `(organization_id, key)` unique |

Migration: `prisma/migrations/20261223072106_init_foundation`.

## Phase 1 block 4 tables

| Table | Purpose | Notable constraints |
| --- | --- | --- |
| `projects` | Delivery container | `(organization_id, key)` unique; key is uppercase alphanumeric, 2–10 chars |
| `project_members` | Membership with a project-specific role | `(project_id, user_id)` unique |
| `project_teams` | Teams linked to a project | `(project_id, team_id)` unique |
| `project_components` | Project modules | `(project_id, name)` unique |
| `milestones` | Dated project checkpoints | Indexed by project and due date |
| `project_activity` | Project activity feed | Newest first per project |

## Phase 1 block 5 tables

| Table | Purpose | Notable constraints |
| --- | --- | --- |
| `project_ticket_counters` | Per-project ticket number allocator | Row lock on create; numbers start at 101 and are never reused |
| `workflow_definitions` | Org template or a project's own copy | One workflow per project |
| `workflow_statuses` | Named statuses with TODO / IN_PROGRESS / DONE categories | Unique key per workflow |
| `workflow_transitions` | Allowed moves, role gates and required fields | Unique from/to pair per workflow |
| `tickets` | Work items | `(project_id, ticket_number)` unique; human key such as `HEY-101` |
| `labels`, `ticket_labels` | Project labels | `(project_id, name)` unique |
| `ticket_watchers`, `ticket_links` | Watchers and typed links | No self-links |
| `ticket_comments`, `ticket_comment_mentions` | Threaded comments and @mentions | Soft delete via `deleted_at` |
| `file_assets`, `ticket_attachments` | Uploaded files | Server-generated storage keys |
| `ticket_status_history`, `ticket_activity` | Status changes and ticket timeline | Newest activity first |
| `custom_field_definitions`, `custom_field_values` | Custom field tables for later UI | Unique value per ticket and field |

Migration: `prisma/migrations/20261223100505_workflows_tickets`.

## Phase 2 block 1 tables

| Table | Purpose | Notable constraints |
| --- | --- | --- |
| `tickets.backlog_rank` | Project backlog order | Lower values appear first |
| `sprints` | Planned, active and completed sprints | One active sprint per project is enforced in the API |
| `sprint_tickets` | Sprint membership history | `(sprint_id, ticket_id)` unique; `removed_at` is null while the ticket is in the sprint |
| `sprint_scope_events` | Tickets added or removed after a sprint starts | Newest first per sprint |
| `sprint_metrics_snapshots` | Completion metrics | Story points stay separate from minute estimates |

Migration: `prisma/migrations/20261223105201_backlog_sprints`.

## Phase 2–4 tables

Migration: `prisma/migrations/20261223140000_phase2_to_4`.

| Area | Tables |
| --- | --- |
| Time | `worklogs`, `active_timers` |
| Notifications | `notifications`, `notification_deliveries` |
| Chat | `chat_channels`, `chat_channel_members`, `chat_messages`, `chat_message_reads`, `chat_pins`, `chat_message_attachments` |
| GitHub | `github_installations`, `github_repositories`, `project_repositories`, `github_events`, `github_commits`, `github_pull_requests`, `ticket_github_links` |
| Automation | `automation_rules`, `automation_executions` |
| AI | `ai_conversations`, `ai_messages`, `ai_usage_records`, `ai_action_proposals` |

`workflow_statuses.wip_limit` stores optional board WIP limits.

## Recently viewed

Migration: `prisma/migrations/20261223190000_ticket_views`.

| Table | Purpose | Notable constraints |
| --- | --- | --- |
| `ticket_views` | Last time a user opened a ticket | `(user_id, ticket_id)` unique; newest `viewed_at` first |

## Workflow

- Change `schema.prisma`, then run `pnpm db:migrate --name <change>`. This creates and applies a migration locally.
- Commit the schema and the migration together. CI applies all migrations to an empty database and fails if the schema and migrations disagree.
- Never edit a migration after it has been merged. Add a new one instead.
- Production uses `pnpm db:deploy`, which only applies migrations and never resets the database.

Phase table lists also appear in [IMPLEMENTATION_PLAN.md](../IMPLEMENTATION_PLAN.md).
