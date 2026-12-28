# Deploying for free, all on Vercel: web + API (+ Neon PostgreSQL + Upstash Redis)

**Cost:** $0, no card. Vercel (two projects), Neon and Upstash free plans.

| Part | Service | Free-plan notes |
| --- | --- | --- |
| Web app | **Vercel** project `heyjinie_pm` (already live) | |
| API | **Vercel** project `heyjinie-api` (Root Directory `apps/api`) | Runs as serverless functions. A function that has been idle takes a few seconds to start (about 7 s for the first sign-in). |
| PostgreSQL | **Neon** free | Use the **pooled** address (host contains `-pooler`). 0.5 GB. |
| Redis | **Upstash** free | Rate limits and sign-in attempt counters. 500,000 commands a month. |

```text
Browser ──https──▶ Vercel web ── /api/v1/* proxied ──▶ Vercel API (functions) ──▶ Neon, Upstash
```

## What is different from a server

Vercel functions are short-lived, so they cannot hold a live connection or run timers. The API detects Vercel (`VERCEL` is set; `SERVERLESS=true` forces it) and:

- **Live updates (chat, board, presence) use polling.** The web app refreshes chat, notifications and boards every 10 seconds while the tab is open (`NEXT_PUBLIC_REALTIME=polling`). Messages show up within about 10 seconds instead of instantly.
- **Background jobs run inline.** Notification emails, automation rules and GitHub events are processed during the request instead of by a queue worker. Nothing is lost; a request that sends many emails is just slower.
- **The hourly "due today" scan does not run.** (It needs a timer. It can be moved to a Vercel Cron job later.)

If you later want instant live updates, run the API on a server platform (see [deploy-vercel-render.md](deploy-vercel-render.md)). Same code, nothing to change.

## 1. Neon (already done)

You have the project. For the API use the **pooled** string: in **Connect**, switch **Connection pooling on**. It looks like:

```text
postgresql://neondb_owner:<password>@ep-xxxx-pooler.c-18.us-east-1.aws.neon.tech/neondb?sslmode=require&pgbouncer=true&connection_limit=1
```

Remove `&channel_binding=require` if present, and add `&pgbouncer=true&connection_limit=1`. The tables were already created with the direct address (migrations run from your PC, see step 5).

## 2. Upstash: Redis

1. https://upstash.com → sign up (GitHub works) → **Create Database**. Name `heyjinie`, type **Regional**, region **N. Virginia (us-east-1)**, **Eviction off**, free plan.
2. Open the database → **Connect** → **ioredis** tab. Copy the address that starts with `rediss://default:` (two s's, it is TLS). That is `REDIS_URL`.

## 3. Vercel: the API project

1. https://vercel.com/heyjinie → **Add New… → Project** → import `HeyJinie/heyjinie_pm` **again** (a second project from the same repository).
2. **Project name:** `heyjinie-api`. **Root Directory:** `apps/api` (keep "Include source files outside of the Root Directory" **on**). **Framework Preset:** Other. Leave build, output and install overrides off: `apps/api/vercel.json` supplies them.
3. **Environment Variables** (Production, Preview), type **Secret** for the first four:

   ```env
   NODE_ENV=production
   SESSION_SECRET=<random, 32+ characters>
   DATABASE_URL=<pooled Neon string from step 1>
   REDIS_URL=<Upstash rediss:// address from step 2>
   COOKIE_SECURE=true
   TRUST_PROXY_HOPS=2
   CORS_ORIGINS=https://<your-web-address>
   WEB_APP_URL=https://<your-web-address>
   ```

   Generate `SESSION_SECRET` with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. Never change it afterwards (that signs everyone out and resets two-step sign-in). **Do not set** `QUICK_LOGIN_ENABLED`, `RATE_LIMIT_ENABLED`, `SWAGGER_ENABLED`.
4. **Deploy.** When it finishes, note the address (for example `https://heyjinie-api.vercel.app`).
5. **Settings → Deployment Protection:** set **Vercel Authentication** to **Disabled** and save. The web project calls this address from the server, and a Vercel login wall would block it.
6. **Settings → General → Node.js Version:** 24.x, then redeploy if you changed it.
7. Check it: open `https://<api-address>/api/v1/health`. It should show `"status":"ok"` with database and Redis `up`.

## 4. Vercel: point the web project at the API

In the **web** project (`heyjinie_pm`) → **Settings → Environment Variables**, type **Config**, Production and Preview:

```env
API_ORIGIN=https://<api-address>
NEXT_PUBLIC_REALTIME=polling
```

Remove `NEXT_PUBLIC_SOCKET_ORIGIN` if it exists. Then **Deployments → ⋯ → Redeploy** (without the build cache): both are read at build time.

## 5. First Super Admin and database changes

The first admin is created once from your PC (done for this database; see [deploy-vercel-render.md](deploy-vercel-render.md) section 4 for the command). Database changes (new migrations) are **not** applied automatically on Vercel. After pulling a change that adds a migration, run from your PC:

```powershell
$env:DATABASE_URL = "<Neon DIRECT string, no -pooler>"
pnpm db:deploy
Remove-Item Env:DATABASE_URL
```

Do this **before** the new code goes live, or right after, and the site works with the new tables.

## 6. Auto-deploy

Both Vercel projects deploy on every push to `main` (and give previews for pull requests). Each project skips a build when nothing in its own folder changed.

## Troubleshooting

| Problem | Likely cause |
| --- | --- |
| Web says "The page could not be found" when signing in | `API_ORIGIN` is missing or was set after the build. Set it and redeploy the web project. |
| API address shows a Vercel login page | Deployment Protection is still on for `heyjinie-api` (step 3.5). |
| `/api/v1/health` says `503 API is starting up` | The API's environment is invalid. Vercel → API project → **Logs**: the message names the variable (never its value). |
| Health shows Redis `down` | `REDIS_URL` must start with `rediss://` and come from Upstash. |
| Prisma error about the query engine or "binary target" | Redeploy without the build cache. The schema already lists `rhel-openssl-3.0.x`. |
| First request is slow | Normal for an idle function; the next ones are fast. |
