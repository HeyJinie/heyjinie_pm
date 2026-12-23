# Architecture overview

Source of truth: `internal_project_management_platform_PRD.md`, section 6. Decisions: [docs/adr](../adr/README.md).

## Runtime

```text
Browser
  │  HTTPS (production) / http://localhost:3000 (local)
  ▼
Next.js web (apps/web) ── rewrites /api/v1/* ──▶ NestJS API (apps/api) ──▶ PostgreSQL (Prisma)
        │                                            │                    ├─▶ Redis (cache, throttling, BullMQ, Socket.IO adapter)
        │                                            │                    └─▶ S3-compatible storage (SeaweedFS locally)
        └── Socket.IO ──▶ API :4000                  └─ Swagger UI at /api/docs (disabled in production by default)
```

In production, Nginx sits in front of both apps (ADR 011).

## Repository

| Path | Contents |
| --- | --- |
| `apps/web` | Next.js App Router, Tailwind 4, shadcn/ui primitives, TanStack Query |
| `apps/api` | NestJS modular monolith. One folder per domain module plus `common/` |
| `packages/shared-types` | API envelope, error codes and shared DTO types. No runtime dependencies. |
| `packages/shared-validation` | Zod schemas used by both apps (pagination, email, timezone, durations) |
| `packages/config` | Shared tsconfig presets and the ESLint base config |
| `prisma` | `schema.prisma`, migrations, development seed |
| `infrastructure/docker` | Local Compose stack |
| `docs` | Plan, task sheet, status, ADRs, architecture, API and operations docs |

Shared packages compile to CommonJS in `dist/`. Run `pnpm build:packages` (the root `dev`, `test` and `typecheck` scripts do this for you) before the apps resolve them.

## API request lifecycle (PRD 6.4)

1. **pino-http** assigns a request ID. A safe incoming `X-Request-Id` is reused; otherwise a new UUID is generated. The ID is echoed in the response header.
2. **helmet**, **CORS allowlist**, **cookie-parser**, and a 1 MB JSON body limit.
3. **ThrottlerGuard** applies a global per-instance limit. Stricter per-route limits arrive with auth.
4. *(Phase 1)* `AuthGuard` resolves the session, then permission guards check the resource scope.
5. **ZodValidationPipe** validates and transforms params, query and body.
6. The domain service runs the business rules inside a Prisma transaction where needed.
7. **ResponseEnvelopeInterceptor** wraps the result as `{ data, meta: { requestId, pagination? } }`.
8. **HttpExceptionFilter** turns any thrown error into `{ error: { code, message, details, requestId } }`. Unknown errors are logged with their stack and returned as a generic `INTERNAL_ERROR`.

## Web conventions

- Business rules live in the API. Components render state and call typed functions in `lib/` and `features/*/`.
- `apiRequest()` in `src/lib/api-client.ts` is the only way the browser calls the API. It throws `ApiError` carrying the envelope fields.
- Every data view handles the PRD 5.5 states using `components/states/states.tsx`: `LoadingRows`, `EmptyState`, `ErrorState` (with retry and the request ID), `PermissionDeniedState` and `NotFoundState`.
- Navigation is defined once in `src/lib/navigation.ts`, in PRD 5.2 order. Live sections include board, time, chat, automation, integrations, AI and analytics.
- The browser opens Socket.IO against `NEXT_PUBLIC_SOCKET_ORIGIN` (default `http://localhost:4000`) because Next.js rewrites do not proxy WebSockets.
- Design tokens are CSS variables in `globals.css`, with light and dark (OS preference) themes. Components use semantic colors only.

## Data

See [data-model.md](data-model.md).
