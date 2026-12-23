# Architecture Decision Records

| ADR | Decision | Status |
| --- | --- | --- |
| [001](001-modular-monolith.md) | Modular monolith | Accepted |
| [002](002-cookie-sessions.md) | Server-side sessions in HTTP-only cookies | Accepted |
| [003](003-organization-scoping.md) | Organization ID on every tenant record | Accepted |
| [004](004-per-project-workflows.md) | Per-project configurable workflows | Accepted |
| [005](005-ticket-number-allocation.md) | Transactional per-project ticket numbers | Accepted |
| [006](006-realtime-socketio.md) | Socket.IO with the Redis adapter | Accepted, Phase 2 |
| [007](007-github-app.md) | GitHub App with server-side secrets | Accepted, Phase 3 |
| [008](008-ai-adapter.md) | Server-side AI adapter; proposals need confirmation | Accepted, Phase 4 |
| [009](009-object-storage.md) | S3-compatible storage; SeaweedFS locally | Accepted |
| [010](010-audit-log.md) | Append-only audit log | Accepted, Phase 1 |
| [011](011-deployment.md) | Compose locally; Nginx with separate processes in production | Accepted |
| [012](012-postgres-search.md) | PostgreSQL full-text search first | Accepted |
| [013](013-dependency-versions.md) | Pin known-stable major versions | Accepted |
| [014](014-live-permission-evaluation.md) | Evaluate permissions live on every request | Accepted |

To propose a change, copy [000-template.md](000-template.md). Any deviation from the PRD needs an ADR before implementation (PRD 1.1).
