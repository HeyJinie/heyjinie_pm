# Heyjinie PM

Internal project management and engineering operations platform: projects, Scrum, tickets, time tracking, chat, GitHub integration, automation, AI assistance and analytics.

- Requirements: [internal_project_management_platform_PRD.md](internal_project_management_platform_PRD.md)
- Plan and tasks: [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md), [docs/TASKSHEET.md](docs/TASKSHEET.md)
- Current status: [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md)

## Stack

pnpm monorepo · Next.js 16 + React 19 + Tailwind 4 + shadcn/ui · NestJS 11 · PostgreSQL 17 + Prisma 6 · Redis 7 · S3-compatible storage · Zod · Jest, Vitest, Supertest · GitHub Actions

## Quick start

```bash
cp .env.example .env    # set SESSION_SECRET
pnpm install
pnpm infra:up
pnpm db:deploy && pnpm db:seed
pnpm dev                # web http://localhost:3000 · API http://localhost:4000/api/v1
```

Full guide: [docs/operations/local-development.md](docs/operations/local-development.md).

## Layout

```text
apps/web                     Next.js app
apps/api                     NestJS modular monolith
packages/shared-types        API envelope and shared types
packages/shared-validation   Shared Zod schemas
packages/config              tsconfig and ESLint presets
prisma/                      Schema, migrations, dev seed
infrastructure/docker/       Local PostgreSQL, Redis, S3
docs/                        ADRs, architecture, API, operations
```

## Documentation

- [Architecture overview](docs/architecture/overview.md)
- [Authentication and sessions](docs/architecture/authentication.md)
- [Data model](docs/architecture/data-model.md)
- [API conventions](docs/api/conventions.md)
- [Architecture decision records](docs/adr/README.md)
- [Local development](docs/operations/local-development.md)
- [Backup and restore](docs/operations/backup-restore.md)
- [Monitoring](docs/operations/monitoring.md)
- [Release checklist](docs/operations/release-checklist.md)
