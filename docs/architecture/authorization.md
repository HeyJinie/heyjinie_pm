# Authorization (RBAC)

PRD sections 3.1–3.3. Implemented in Phase 1, blocks 2 and 3. Decisions: ADR 003 and ADR 014.

## Model

```text
permissions (global catalogue, from code)
      ▲
role_permissions
      │
roles (per organization; 10 system roles + custom roles)
      ▲
user_roles (organization-level assignment)
      │
users
```

- **Catalogue.** Lives in `packages/shared-types/src/permissions.ts`. The API upserts it into `permissions` on every startup.
- **System roles.** The 10 PRD 3.1 roles are created for each organization.
  - An admin can change a system role's permissions, but not its name.
  - Super Admin is locked: it always holds every permission, and it is re-synced on startup.
  - Changing a system role's default permissions in code affects only organizations created afterwards. Existing roles keep what admins chose.
- **Project roles.** Project-specific roles come with project membership in block 4 (P1-19). A person may be a Developer in one project and a Project Manager in another. Project-level permissions can narrow organization-level ones (PRD 3.3).

### Permissions added beyond the PRD 3.2 list

| Permission | Why |
| --- | --- |
| `organization.manage` | PRD 4.2 organization settings need an explicit permission |
| `departments.manage` | PRD 4.2 department management. `teams.manage` exists, but nothing covered departments. |

## Request pipeline

Global guards run in this order:

1. `ThrottlerGuard`
2. `AuthGuard`: session required unless the route is marked `@Public()`
3. `CsrfGuard`
4. `PermissionsGuard`

`PermissionsGuard` loads the caller's permissions from the database once per request and stores them on the request. `@RequirePermissions('users.read', …)` requires all of the listed permissions. A route with no decorator needs only a valid session.

Resource checks happen in services. Every query is filtered by `organizationId` from the session, never from the request.

## Rules enforced

| Rule | Where |
| --- | --- |
| Deny by default: no session, no access | `AuthGuard` (global) |
| Organization isolation, including when IDs are guessed | Services filter by `auth.organizationId`; another organization's records return 404. `OrgRefsService` validates every ID in a request body (manager, department, head, lead, role, member) against the caller's organization. Composite foreign keys repeat the check in PostgreSQL. |
| No privilege escalation | `PermissionsService.assertCanGrant`. Nobody can assign, invite into, create or edit a role that holds a permission they lack. Removing a role follows the same rule, so a lesser admin cannot strip a Super Admin. |
| At least one active Super Admin | Deactivating or un-roling the last Super Admin returns 409 |
| No self-deactivation | Returns 409 |
| Deactivation is immediate | All of the user's sessions and pending invitations are revoked in the same transaction |
| Own profile is always readable | `GET /users/:id` allows the caller's own ID without `users.read` |
| Administrative actions are audited | Every write in these modules writes an `audit_logs` entry in the same transaction |

## Endpoints

| Endpoint | Permission |
| --- | --- |
| `GET /users` | `users.read` |
| `POST /users/invitations` | `users.create`, plus the escalation check for the chosen roles |
| `GET /users/:id` | `users.read`, or your own ID |
| `PATCH /users/:id` | `users.update` |
| `PATCH /users/:id/status` | `users.deactivate` |
| `POST /users/:id/sessions/revoke` | `users.deactivate` (addition: admin revocation, PRD 4.1) |
| `POST /users/:id/roles`, `DELETE /users/:id/roles/:roleId` | `roles.manage`, plus the escalation check |
| `GET /roles` | `users.read` |
| `POST /roles`, `PATCH /roles/:id`, `PUT /roles/:id/permissions` | `roles.manage`, plus the escalation check |
| `GET /permissions` | `roles.manage` |
| `GET /departments` | `users.read` |
| `POST /departments`, `PATCH /departments/:id` | `departments.manage` |
| `GET /teams`, `GET /teams/:id` | `teams.read` |
| `POST /teams`, `PATCH /teams/:id`, `POST /teams/:id/members`, `DELETE /teams/:id/members/:userId` | `teams.manage` |
| `GET /organization` | Any signed-in user |
| `PATCH /organization` | `organization.manage` |
| `GET /projects` | `projects.read`; non-members only see projects they belong to, plus organization-visible projects. Super Admin and Organization Admin see every project in the organization. |
| `POST /projects` | `projects.create` |
| `GET /projects/:id` | `projects.read` plus membership or organization visibility. Guessing an ID returns 404. |
| `PATCH /projects/:id` | `projects.update`, narrowed by the caller's project role |
| `POST /projects/:id/archive`, `POST /projects/:id/restore` | `projects.archive` |
| `POST/PATCH/DELETE /projects/:id/members...` | `projects.manage_members`, plus anti-escalation on the assigned project role |
| `GET /projects/:id/activity` | `projects.read` plus project access |
| `GET /projects/:id/workflow` | `projects.read` plus project access |
| `POST/PATCH /projects/:id/workflow...` | `tickets.manage_fields` |
| `GET /projects/:id/tickets` | `tickets.read` plus project access |
| `POST /projects/:id/tickets` | `tickets.create` |
| `GET /tickets/:id` | `tickets.read`; guessed IDs and keys return 404 |
| `PATCH /tickets/:id` | `tickets.update` |
| `POST /tickets/:id/assign` | `tickets.assign` |
| `POST /tickets/:id/transition` | `tickets.transition`, plus the transition's role and field rules |
| `DELETE /tickets/:id` | `tickets.delete` |
| `GET /projects` | `projects.read`; non-members only see projects they belong to, plus organization-visible projects. Super Admin and Organization Admin see every project in the organization. |
| `POST /projects` | `projects.create` |
| `GET /projects/:id` | `projects.read` plus membership or organization visibility. Guessing an ID returns 404. |
| `PATCH /projects/:id` | `projects.update`, narrowed by the caller's project role |
| `POST /projects/:id/archive`, `POST /projects/:id/restore` | `projects.archive` |
| `POST/PATCH/DELETE /projects/:id/members...` | `projects.manage_members`, plus anti-escalation on the assigned project role |
| `GET /projects/:id/activity` | `projects.read` plus project access |
| `GET /dashboard` | Signed-in user; ticket lists only include projects the caller can see |
| `GET /my-work` | Signed-in user with ticket visibility; assigned, reported or watching |
| `GET /audit-logs` | `audit.read` |
| `GET /backlog`, `GET /projects/:id/backlog` | `tickets.read` plus project access |
| `POST /projects/:id/backlog/reorder`, `POST /projects/:id/backlog/move` | `sprints.manage` |
| `GET /sprints`, `GET /projects/:id/sprints`, `GET /sprints/:id` | `tickets.read` plus project access |
| `POST /projects/:id/sprints`, `PATCH /sprints/:id`, start, complete, add/remove/reorder tickets | `sprints.manage` |

## Web

`GET /auth/me` returns the caller's permission list. The web app uses it only to show or hide navigation, tabs and buttons (`useCan`, `visibleNav`). If someone reaches a screen anyway, the API answers 403 and the screen shows the permission-denied state.
