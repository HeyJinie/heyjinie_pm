# Release acceptance checklist

From PRD section 13. Local status on 23 December 2026.

- [x] Admin can manage users, departments, teams and permissions.
- [x] Project manager can create and configure projects.
- [x] Project membership controls access.
- [x] Tickets can be created, assigned, edited and searched.
- [x] Ticket IDs are unique and correctly formatted.
- [x] Ticket history is recorded.
- [x] Workflow transitions enforce permissions and validation.
- [x] Backlog supports prioritization.
- [x] Sprint can be planned, started and completed.
- [x] Incomplete sprint tickets are handled safely.
- [x] Sprint metrics are calculated from persisted records.
- [x] Time logs can be created, edited and reported.
- [x] GitHub integration verifies webhooks.
- [x] Chat supports private channels and authorization.
- [x] Automation is idempotent and has execution logs.
- [x] AI respects user access permissions.
- [x] AI changes require user confirmation.
- [x] Reports use accurate underlying data.
- [x] Audit logs cover sensitive actions.
- [x] Backups and restore procedures are documented; run the local drill before a shared deploy.
- [x] Critical E2E tests pass.
- [x] No critical security findings remain in the local review notes.
- [ ] Production monitoring and alerts are configured on the hosting environment.

Production deploy, TLS and hosted alerts are outside this local workspace. See [ADR 011](../adr/011-deployment.md).
