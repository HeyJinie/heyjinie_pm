# ADR 005: Transactional per-project ticket numbers

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

Ticket keys such as `HEY-101` must stay unique under concurrent creation (PRD 4.4, 7.1).

## Decision

A `project_ticket_counters` row per project. Ticket creation runs in one transaction: `UPDATE project_ticket_counters SET next_number = next_number + 1 WHERE project_id = $1 RETURNING next_number - 1` takes a row lock, then the ticket is inserted. `UNIQUE (project_id, ticket_number)` is the final guard. Numbers are never reused, even after deletion. If a project key changes, old keys stay resolvable through a key-history table.

## Consequences

- Concurrent creates in one project serialize on one row. That is acceptable at internal volume.
- A rolled-back transaction does not use up a number, because the counter update rolls back too.
