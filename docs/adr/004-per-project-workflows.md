# ADR 004: Per-project configurable workflows

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

PRD 1.3 forbids one hardcoded workflow for every project. PRD 4.4 defines default statuses and transition rules.

## Decision

Statuses and transitions are data (`workflow_definitions`, `workflow_statuses`, `workflow_transitions`). A new project gets a copy of the organization's default workflow. Tickets reference a status row by ID. Each status has a category (`TODO`, `IN_PROGRESS`, `DONE`) so reports work across different workflows. The transition engine checks permission, required fields and validators on the server.

## Consequences

- Editing one project's workflow never changes other projects.
- Reports use status categories, not status names.
- Deleting a status that tickets use requires mapping those tickets to another status first.
