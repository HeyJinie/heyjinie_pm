# Local development

## Prerequisites

- Node.js 24 LTS (minimum 22.12). See `.nvmrc`.
- pnpm 10: `npm i -g pnpm@10.34.10`, or `corepack enable` where it has permission.
- Docker Desktop (or Docker Engine) with Compose v2.

## First run

```bash
cp .env.example .env          # then set SESSION_SECRET (command in the file)
pnpm install                  # also generates the Prisma client
pnpm infra:up                 # PostgreSQL 17, Redis 7, SeaweedFS (S3) + bucket
pnpm db:deploy                # apply migrations
pnpm db:seed                  # Internal Company organization (idempotent)
pnpm dev                      # API :4000 and web :3000
```

Open:

- Web: http://localhost:3000. Sign in with a demo account (see below).
- Email inbox (Mailpit): http://localhost:8025. Password-reset and invitation emails land here.
- API health: http://localhost:4000/api/v1/health
- Swagger: http://localhost:4000/api/docs
- Socket.IO: browser connects to `NEXT_PUBLIC_SOCKET_ORIGIN` (default http://localhost:4000). Next.js rewrites do not proxy WebSockets.

## Demo accounts (local only)

`pnpm db:seed` creates these in the "Internal Company" organization. The password is `SEED_DEMO_PASSWORD` from `.env`.

| Email | Role |
| --- | --- |
| `admin@demo.heyjinie.local` | Super Admin |
| `pm@demo.heyjinie.local` | Project manager |
| `dev@demo.heyjinie.local` | Developer |
| `qa@demo.heyjinie.local` | QA engineer |
| `invited@demo.heyjinie.local` | Employee. Invited, not yet active; the seed prints an invitation link. |

Re-running the seed never overwrites a demo user's password or status. It only issues a new invitation link while the invited user is still pending.

Outside production, the login screen also lists every account in the database. Click an active user to sign in without typing a password. Invited and deactivated accounts appear in the list but cannot sign in. These endpoints return 404 when `NODE_ENV=production`.

## Everyday commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Builds the shared packages, then runs API and web in watch mode |
| `pnpm lint` / `pnpm typecheck` | Run across every workspace |
| `pnpm test` | Unit tests. No Docker needed. |
| `pnpm test:e2e` | API end-to-end tests against the real PostgreSQL and Redis |
| `pnpm build` | Production build of every workspace |
| `pnpm format` | Prettier |
| `pnpm db:migrate --name <change>` | Create and apply a migration after editing `schema.prisma` |
| `pnpm db:reset` | Drop, re-migrate and re-seed the **local** database |
| `pnpm db:studio` | Prisma Studio |
| `pnpm infra:down` | Stop containers. Data persists in Docker volumes. |
| `node scripts/backup-local.mjs` | Dump the local PostgreSQL database into `backups/` |
| `node scripts/restore-local.mjs <file>` | Restore a dump created by the backup script |
| `node scripts/load-probe.mjs` | Measure local health-check latency |

## Ports

| Service | Port | Variable |
| --- | --- | --- |
| Web | 3000 | – |
| API | 4000 | `API_PORT` |
| PostgreSQL | 5432 | `POSTGRES_PORT` |
| Redis | 6379 | `REDIS_PORT` |
| S3 (SeaweedFS) | 9000 | `S3_PORT` |
| SMTP (Mailpit) | 1025 | `SMTP_PORT` |
| Mail inbox UI (Mailpit) | 8025 | `MAILPIT_UI_PORT` |

If a port is taken, change the variable in `.env` and the matching URL (`DATABASE_URL`, `REDIS_URL`, `S3_ENDPOINT`).

## Troubleshooting

- **API exits with "Invalid environment configuration".** The message names each bad variable. Compare `.env` with `.env.example`.
- **Dashboard shows "API unreachable".** The API is not running on port 4000, or `API_ORIGIN` points somewhere else.
- **Health shows "Degraded".** Run `docker compose -f infrastructure/docker/docker-compose.yml ps`. The API keeps running and recovers by itself when the dependency comes back.
- **`@hey/shared-*` cannot be resolved.** Run `pnpm build:packages`.
- **`prisma generate` fails with `EPERM ... query_engine-windows.dll.node` (Windows).** A running API process has the Prisma engine locked. Stop the dev servers, check nothing is still listening on port 4000, and retry. Stopping `pnpm dev` from some terminals can leave the API's child `node` process running.
- **Next.js creates `apps/web/AGENTS.md`.** This is expected. Next 16.5 writes a pointer to its bundled docs for AI coding tools.
- **AI drafts return 503.** Set `AI_API_KEY` on the API. The UI does not simulate a provider.
- **GitHub App install URL is empty.** Set `GITHUB_APP_SLUG`. Local mapping still works without App credentials outside production.
- **Board does not live-update.** Confirm the API is on port 4000 and the browser can open Socket.IO there.
