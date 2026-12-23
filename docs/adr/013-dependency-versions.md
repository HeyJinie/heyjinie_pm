# ADR 013: Pin known-stable major versions

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

When Phase 0 started, newer majors existed for several core tools: TypeScript 7, NestJS 12, Prisma 7 and 8, and ESLint 10. They change compilers, configuration formats and runtime behaviour. The PRD asks for production quality and a runnable app after every milestone.

## Decision

Pin exact versions on proven majors: TypeScript 5.9, NestJS 11, Prisma 6.19, ESLint 9, Jest 30, Vitest 3, Next.js 16, React 19, Tailwind 4, Zod 4, Node 24 LTS (minimum 22.12) and pnpm 10. Versions are exact in `package.json`, and `pnpm-lock.yaml` is committed.

**Security takes precedence over the version policy.** If a pinned major has an unpatched high-severity advisory, move to the oldest patched release that is at least two weeks old. Exceptions so far:

- **nodemailer 10.6.5** (Phase 1, 23 Dec 2026). Every 7.x release is affected by GHSA-v53p-9fqp-m79j and GHSA-r7g4-qg5f-qqm2. The API uses only `createTransport` and `sendMail`, which were verified against Mailpit.
- **Transitive overrides** for `effect` and `deepmerge-ts` (Prisma CLI config loader), in `pnpm-workspace.yaml`.

## Consequences

- A stable foundation with fewer unknown breaking changes.
- Each major upgrade is a deliberate task with its own ADR. The first candidates are Prisma 7+ (driver adapters, `prisma.config.ts`) and TypeScript 7, ideally before Phase 2 grows the codebase.
