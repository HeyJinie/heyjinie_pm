# ADR 010: Append-only audit log

- **Status:** Accepted (table in Phase 1)
- **Date:** 2026-12-23

## Context

PRD 9.3 lists the events to audit and forbids storing passwords, tokens or unnecessary sensitive content.

## Decision

An `audit_logs` table, written only through `AuditService` in the same transaction as the change it records. Fields: actor, organization, action, resource type and ID, request ID, IP, user agent, and redacted before/after JSON. The application has no update or delete path. In production, the application's database role has no UPDATE or DELETE grant on the table.

## Consequences

- Investigations can rely on the log being complete for audited actions.
- Retention and archiving need a documented policy before launch (Phase 5).
