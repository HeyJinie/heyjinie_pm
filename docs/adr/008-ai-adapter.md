# ADR 008: Server-side AI adapter; proposals need confirmation

- **Status:** Accepted (implementation in Phase 4)
- **Date:** 2026-12-23

## Context

PRD 1.3 and 4.10 forbid unapproved AI changes and require permission-aware context.

## Decision

A provider-neutral `AiProvider` interface in the API, with OpenAI as the first implementation (PRD 6.1). Retrieval returns only records the caller can read, and retrieved content is treated as untrusted input. The AI produces `ai_action_proposals`. A user confirms each one, and the confirmed change runs through the normal service and permission checks. Usage and accepted actions are audited.

## Consequences

- The AI can never do anything the user could not do themselves.
- The provider can change without touching domain modules.
