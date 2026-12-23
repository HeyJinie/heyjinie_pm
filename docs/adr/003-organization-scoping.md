# ADR 003: Organization ID on every tenant record

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

The first release serves one company (PRD 2.2), but the data model must be SaaS-ready (PRD 7.1). PRD 7.4 asks that organization IDs match across related records.

## Decision

Every tenant-owned table has a non-null `organization_id`. Where a child row references a tenant-owned parent, we prefer a composite foreign key on `(organization_id, parent_id)` against a unique `(organization_id, id)` on the parent, so PostgreSQL rejects cross-tenant links. Example: `user_sessions(organization_id, user_id) → users(organization_id, id)`. Services always filter by the caller's organization taken from the session, never from the request body.

## Consequences

- A cross-tenant data leak needs both a service bug and a constraint gap.
- Slightly wider indexes and foreign keys.
- Adding real multi-tenancy later is mostly onboarding and billing work, not a schema rewrite.
