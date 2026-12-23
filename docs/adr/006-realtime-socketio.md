# ADR 006: Socket.IO with the Redis adapter

- **Status:** Accepted (implementation in Phase 2)
- **Date:** 2026-12-23

## Context

Chat, board updates, notifications and presence need push delivery (PRD 6.6). The API must scale horizontally.

## Decision

Socket.IO on the Nest API with `@socket.io/redis-adapter`. Connections authenticate with the same session cookie. Every room join is authorized on the server against channel or project membership. PostgreSQL stores everything durable; sockets only carry notifications of changes.

## Consequences

- After a dropped connection, clients reconnect and refetch over REST, so no data is lost.
- Nginx needs WebSocket upgrade configuration.
