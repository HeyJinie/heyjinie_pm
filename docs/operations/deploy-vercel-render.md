# Deploying for free: Vercel (web) + Render (API, Redis) + Neon (PostgreSQL)

**Cost:** $0. All three free plans need no card for this setup.

| Part | Service | Free-plan limits that matter |
| --- | --- | --- |
| Web app | **Vercel** Hobby | Plenty for an internal team. |
| API (NestJS, Socket.IO, background jobs) | **Render** free web service | **Sleeps after 15 minutes without requests.** The next request wakes it in about 30–60 seconds. 512 MB memory. |
| Redis | **Render** free Key Value | 25 MB, no disk persistence. A restart empties queued jobs and rate-limit counters, and nothing else is lost. |
| PostgreSQL | **Neon** free | 0.5 GB storage. Pauses after 5 minutes idle and wakes in about a second. |

**Why the API isn't on Vercel:** it needs an always-on server for live chat and board updates (Socket.IO) and background jobs (BullMQ). Vercel's serverless functions can't run it.

**Auto-deploy:** after setup, every push to `main` on GitHub redeploys Vercel, and redeploys Render once the CI checks pass.

```text
Browser ──https──▶ Vercel (web)  ── /api/v1/* proxied ──▶ Render (API) ──▶ Neon (PostgreSQL), Render Key Value (Redis)
   └──── live connection (Socket.IO, with a 1-minute ticket) ─────▶ Render (API)
```

The browser only ever sends API calls to the Vercel address, so the sign-in cookie stays first-party. The live connection goes straight to Render, using a short ticket fetched through Vercel (`POST /api/v1/realtime/ticket`).

Repository: `https://github.com/HeyJinie/heyjinie_pm` · Config in the repo: [`render.yaml`](../../render.yaml), [`apps/web/vercel.json`](../../apps/web/vercel.json).

---

## 1. Neon: PostgreSQL

1. Go to https://neon.tech and sign up (GitHub sign-in works). Create a project named `heyjinie-pm`, with region **AWS US East (N. Virginia)** to sit next to Render.
2. On the project dashboard, click **Connect**. Turn **Connection pooling off** so you get the direct address (the host has no `-pooler`). Migrations need the direct connection.
3. Copy the connection string. It looks like:

   ```text
   postgresql://neondb_owner:xxxx@ep-xxxx.us-east-1.aws.neon.tech/neondb?sslmode=require
   ```

   If it ends with `&channel_binding=require`, delete that part. Keep `?sslmode=require`. This is your **DATABASE_URL**. It contains the password, so keep it private.

## 2. Render: API and Redis (from the Blueprint)

1. Go to https://render.com and sign up with GitHub. When asked, allow the Render GitHub app access to the **HeyJinie** organization, repository `heyjinie_pm`.
2. Click **New → Blueprint**, pick `HeyJinie/heyjinie_pm`, branch `main`. Render reads `render.yaml` and shows two resources: **heyjinie-api** (web service, Free) and **heyjinie-redis** (Key Value, Free).
3. It asks for three values:
   - `DATABASE_URL`: the Neon string from step 1.
   - `CORS_ORIGINS`: your Vercel address, for example `https://heyjiniepm-git-main-heyjinie.vercel.app` (`https://`, no trailing slash).
   - `WEB_APP_URL`: the same Vercel address.
4. Click **Deploy Blueprint**. The first build takes about 5 minutes.
5. Open **heyjinie-api**. The address at the top, for example `https://heyjinie-api.onrender.com`, is your **API address**. Test it: `https://<api-address>/api/v1/health` should show `"status":"ok"`.

`render.yaml` sets everything else:
- **Build:** pnpm install, then build the shared packages and the API.
- **Start:** runs the database migrations (`pnpm db:deploy`), then starts the API. Render's free plan has no separate pre-deploy step.
- **Health check:** `/api/v1/health`.
- **Variables:** `NODE_ENV=production`, `COOKIE_SECURE=true`, `TRUST_PROXY_HOPS=2`, a random `SESSION_SECRET` (generated once by Render; don't change it, because that signs everyone out and resets two-step sign-in), and `REDIS_URL` wired to the Key Value store.

Render sets `PORT` itself, and the API reads it.

**Do not set** `QUICK_LOGIN_ENABLED` (the API refuses to start with it on in production), `RATE_LIMIT_ENABLED` or `SWAGGER_ENABLED`.

### Optional services (add later, in heyjinie-api → Environment)

| Feature | Variables | Without them |
| --- | --- | --- |
| Email (password reset, invitations) | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`, for example from Brevo or Resend (both have free plans) | Emails fail quietly (logged). Admins can still create accounts with temporary passwords. |
| File uploads (attachments, avatars) | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`, for example a Cloudflare R2 bucket (free up to 10 GB; keep it private) | Uploads say "File storage is not configured." |
| GitHub App | `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET` | GitHub linking is off in production. |
| AI drafts | `AI_API_KEY` (plus optional `AI_API_URL`, `AI_MODEL`) | AI says it is not configured. |

## 3. Vercel: web app

1. https://vercel.com/heyjinie → project `heyjinie_pm` (already imported).
2. **Settings → Build and Deployment:** Root Directory `apps/web`, Framework Preset **Next.js**, with all overrides off. `apps/web/vercel.json` supplies the install and build commands.
3. **Settings → Environment Variables** (type **Config**, environments Production and Preview):

   ```env
   API_ORIGIN=https://<your-render-api-address>
   NEXT_PUBLIC_SOCKET_ORIGIN=https://<your-render-api-address>
   ```

   No trailing slash. Both are read **at build time**, so after adding or changing them, redeploy (Deployments → … → Redeploy, without the build cache).
4. **Settings → General → Node.js Version:** 24.x, matching the repo's `.nvmrc`.

## 4. Create the first Super Admin (once)

The demo seed never runs in production. Instead, run this **from your PC** against the Neon database:

```powershell
$env:DATABASE_URL = "<the Neon connection string>"
pnpm admin:bootstrap -- --org "Heyjinie" --slug heyjinie --email you@heyjinie.com --name "Your Name"
Remove-Item Env:DATABASE_URL
```

(Needs `pnpm install` done in the project folder. The API must have started once, so the migrations have created the tables.)

It prints a **temporary password once**. Sign in on the Vercel address with it, and you're asked to choose a new password straight away. Then turn on two-step sign-in in **My profile**. Running it again for the same organization is refused once it has an active Super Admin. Add everyone else from **Administration → Employees**.

## 5. Auto-deploy on every push

- **Vercel:** a push to `main` builds and goes live in **Production**. Pull requests get a **Preview** link. Previews call the same API, which only accepts the addresses in `CORS_ORIGINS`, so treat previews as visual checks.
- **Render:** `autoDeployTrigger: checksPass` in `render.yaml` deploys `main` only after the GitHub Actions CI run for that commit passes (lint, typecheck, tests, build). A broken push never reaches production. If the new version fails its health check, the previous one keeps serving.

Day to day:

```powershell
git add -A
git commit -m "Describe the change"
git push      # Vercel and Render deploy main automatically
```

## 6. Living with the free plan

- **First visit after a quiet spell is slow** (the API wakes in about 30–60 seconds; sign-in may show "server unavailable" once, then work on retry). To keep it awake during work hours, a free uptime monitor (for example UptimeRobot) can call `https://<api-address>/api/v1/health` every 10 minutes. Render's free plan includes 750 hours a month, which is enough for one service running all the time.
- While the API sleeps, background jobs pause: notification emails and the hourly due-date scan run when it next wakes.
- If you outgrow it, change `plan: free` to `starter` in `render.yaml` (about $7/month) for an API that never sleeps. Nothing else changes.

## 7. After the first deploy: checklist

- [ ] `https://<api>/api/v1/health` shows `ok` (database and Redis `up`).
- [ ] Sign in on the web address with the bootstrap admin, and change the password.
- [ ] Open Team Chat or a board in two browsers: live updates arrive. This confirms the ticket-based connection.
- [ ] **Administration → Audit log:** the sign-in shows **your** IP address. If every entry shows the same Vercel or Render IP, change `TRUST_PROXY_HOPS` in Render (try `1` or `3`). Rate limits rely on the right IP.
- [ ] Turn on two-step sign-in for the admin account.
- [ ] Keep the GitHub repository **private**.

## Troubleshooting

| Problem | Likely cause |
| --- | --- |
| Render build fails at `corepack` or `pnpm: not found` | In heyjinie-api → Settings, change the Build Command to start with `npm install -g pnpm@10.34.10 &&` in place of `corepack enable &&`. |
| API log says "Invalid environment configuration" | A variable is missing or invalid. The log names it (never the value). Check `DATABASE_URL` (must start with `postgresql://`) and `CORS_ORIGINS` (full `https://` URLs). |
| Migrations fail or hang at start | `DATABASE_URL` is Neon's pooled address. Use the direct one (no `-pooler` in the host). |
| Sign-in page loads, but signing in says the server is unavailable | The API is waking up (retry after a minute), or `API_ORIGIN` on Vercel is wrong or was set after the build. Fix it and redeploy. |
| Signed in, but chat or board updates don't arrive live | `NEXT_PUBLIC_SOCKET_ORIGIN` on Vercel, or `CORS_ORIGINS` on Render, doesn't match the real addresses exactly. |
