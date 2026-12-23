# ADR 001: Modular monolith

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

PRD 1.3 forbids microservices initially. PRD 6.2 lists about 23 domain modules that must keep their own business logic and persistence access.

## Decision

One NestJS application (`apps/api`), one PostgreSQL database. Each domain is a Nest module under `apps/api/src/<domain>/` that owns its services and its Prisma queries. Modules call each other through exported services or domain events, not through each other's tables. A separate worker process (BullMQ) runs from the same codebase from Phase 2.

## Consequences

- One deploy, one transaction boundary, simple local setup.
- Module boundaries are enforced by convention and review, not by the network. Revisit with lint rules for cross-module imports if boundaries erode.
- A module can be extracted later if load or ownership requires it.
