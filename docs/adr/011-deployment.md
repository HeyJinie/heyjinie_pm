# ADR 011: Docker Compose locally; Nginx with separate web, API and worker in production

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

PRD 6.1 targets an Ubuntu VPS behind Nginx, with GitHub Actions for CI.

## Decision

Locally, Docker Compose runs only the infrastructure (PostgreSQL, Redis, object storage). The apps run on the host with hot reload. In production, Nginx terminates TLS and sends `/api/` and WebSocket traffic to the API and everything else to Next.js. Web, API and worker run as separate processes or containers built from the same commit. `prisma migrate deploy` runs before the new API version starts.

## Consequences

- Local development needs no container rebuilds.
- The production Dockerfiles and Nginx config arrive with the Phase 5 staging deploy.
