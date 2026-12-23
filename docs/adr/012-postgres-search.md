# ADR 012: PostgreSQL full-text search first

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

Ticket, user and message search is required (PRD 4.4, 4.9). Data volume is at internal-company scale.

## Decision

PostgreSQL `tsvector` columns with GIN indexes, plus trigram indexes for key and title lookup. No Elasticsearch or OpenSearch in the first release.

## Consequences

- No extra infrastructure, and search results are transactionally consistent.
- Revisit if p95 search latency exceeds the 500 ms target in load tests.
