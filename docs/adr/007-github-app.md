# ADR 007: GitHub App with server-side secrets

- **Status:** Accepted (implementation in Phase 3)
- **Date:** 2026-12-23

## Context

PRD 4.8 requires a GitHub App, verified webhooks, idempotent processing and no tokens in the browser.

## Decision

A GitHub App, not OAuth personal tokens. The private key and webhook secret live only in server configuration. Installation tokens are short-lived and minted on demand. Each webhook is verified with HMAC-SHA256 in constant time, stored by delivery ID (unique) and processed by a BullMQ job. Duplicate deliveries are acknowledged with no side effects.

## Consequences

- Organization admins control repository access in GitHub.
- A merged pull request may suggest a transition or run a configured automation, but never marks a ticket Done by default.
