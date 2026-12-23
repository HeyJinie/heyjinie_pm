# ADR 009: S3-compatible object storage; SeaweedFS for local development

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

Attachments and avatars need durable storage outside the web root, with authorized downloads (PRD 9.2). The implementation plan proposed MinIO for local development. During Phase 0, the MinIO images could no longer be pulled from Docker Hub or quay.io.

## Decision

The API talks to storage only through the S3 API, configured by `S3_*` variables. Local development uses SeaweedFS (`chrislusf/seaweedfs`, Apache-2.0), whose S3 gateway is exposed on host port 9000. Production may use any S3-compatible service. Objects get server-generated keys. The API authorizes every download and then serves it through a short-lived signed URL.

## Consequences

- Switching storage providers changes configuration only.
- This is a recorded deviation from the plan's MinIO choice. Nothing the application sees changes.
