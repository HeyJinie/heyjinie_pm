# Deploying: Vercel (web) + Railway (API, PostgreSQL, Redis)

**Why two platforms:**
- **Vercel** hosts the Next.js web app.
- **Railway** hosts the NestJS API, which needs an always-on server: live chat and board updates (Socket.IO), background jobs (BullMQ), PostgreSQL and Redis. Vercel's serverless functions cannot run it.

**Auto-deploy:** after setup, every push to `main` on GitHub redeploys both automatically.

```text
Browser ──https──▶ Vercel (web)  ── /api/v1/* proxied ──▶ Railway (API) ──▶ PostgreSQL, Redis
   └──── live connection (Socket.IO, with a 1-minute ticket) ─────▶ Railway (API)
```

The browser only ever sends API calls to the Vercel address, so the sign-in cookie stays first-party. The live connection goes straight to Railway, using a short ticket fetched through Vercel (`POST /api/v1/realtime/ticket`).

Repository: `https://github.com/HeyJinie/heyjinie_pm` · Config in the repo: [`railway.json`](../../railway.json), [`apps/web/vercel.json`](../../apps/web/vercel.json).

---

## 1. Railway: API, PostgreSQL and Redis

1. Go to https://railway.com → **New Project → Deploy from GitHub repo** → pick `HeyJinie/heyjinie_pm`. Approve GitHub access if asked.
2. In the project, click **+ Create → Database → PostgreSQL**, then **+ Create → Database → Redis**.
3. Open the API service (named after the repo) → **Settings**:
   - **Root Directory:** leave empty (the repo root). `railway.json` there sets the build, start, migrations and health check.
   - **Networking → Generate Domain.** You get something like `heyjinie-pm-production.up.railway.app`. This is the **API address**.
4. **Variables** tab of the API service. Add these with **Raw Editor**, replacing the `<...>` parts:

   ```env
   NODE_ENV=production
   LOG_LEVEL=info
   APP_VERSION=${{RAILWAY_GIT_COMMIT_SHA}}
   DATABASE_URL=${{Postgres.DATABASE_URL}}
   REDIS_URL=${{Redis.REDIS_URL}}
   SESSION_SECRET=<paste a new random value, see below>
   COOKIE_SECURE=true
   TRUST_PROXY_HOPS=2
   CORS_ORIGINS=https://<your-vercel-address>
   WEB_APP_URL=https://<your-vercel-address>
   ```

   - **SESSION_SECRET:** generate one on your PC with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`. Use a **new** value, not the one in your local `.env`. Changing it later signs everyone out and resets two-step sign-in.
   - **CORS_ORIGINS and WEB_APP_URL:** you get the Vercel address in step 2. Put `https://example.vercel.app` for now and fix it in step 3.
   - **PORT** is set by Railway automatically; the API reads it.
   - **Do not set** `QUICK_LOGIN_ENABLED` (the API refuses to start with it on in production), `RATE_LIMIT_ENABLED` or `SWAGGER_ENABLED`.
5. Deploy. Each deploy runs `pnpm db:deploy` (database migrations) first, then starts the API. Railway waits for `GET /api/v1/health` to answer `200` before switching traffic.

### Optional services (add later)

| Feature | Variables | Without them |
| --- | --- | --- |
| Email (password reset, invitations) | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`, for example from Resend, Postmark or SendGrid SMTP | Emails fail quietly (logged). Admins can still create accounts with temporary passwords. |
| File uploads (attachments, avatars) | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`, for example a Cloudflare R2 or AWS S3 bucket (keep it private) | Uploads say "File storage is not configured." |
| GitHub App | `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET` | GitHub linking is off in production. |
| AI drafts | `AI_API_KEY` (plus optional `AI_API_URL`, `AI_MODEL`) | AI says it is not configured. |

## 2. Vercel: web app

1. https://vercel.com/heyjinie → **Add New… → Project** → import `HeyJinie/heyjinie_pm` (install the Vercel GitHub app for the HeyJinie organization if asked).
2. **Configure Project:**
   - **Root Directory:** `apps/web` (click *Edit* and pick it).
   - **Framework:** Next.js (detected). Install and build commands come from `apps/web/vercel.json`. Leave the overrides off.
3. **Environment Variables** (Production and Preview):

   ```env
   API_ORIGIN=https://<your-railway-api-address>
   NEXT_PUBLIC_SOCKET_ORIGIN=https://<your-railway-api-address>
   ```

   No trailing slash. Both are read **at build time**, so changing them later needs a redeploy (Deployments → … → Redeploy).
4. **Deploy.** The address shown (for example `heyjinie-pm.vercel.app`, or your own domain later) is your **web address**.
5. **Settings → General → Node.js Version:** 24.x, matching the repo's `.nvmrc`.

## 3. Connect the two

1. In Railway, set `CORS_ORIGINS` and `WEB_APP_URL` to the real Vercel address (`https://…`, no trailing slash). Railway redeploys on its own.
2. Open `https://<railway-api-address>/api/v1/health`. It should show `"status":"ok"` with database and Redis `up`.
3. Open the Vercel address. The sign-in page should load.

## 4. Create the first Super Admin (once)

The demo seed never runs in production. Instead, run this **from your PC** against the Railway database:

1. In Railway, open **Postgres → Variables** and copy **`DATABASE_PUBLIC_URL`**.
2. In PowerShell in the project folder (with `pnpm install` and `pnpm build:packages` done):

   ```powershell
   $env:DATABASE_URL = "<paste DATABASE_PUBLIC_URL>"
   pnpm admin:bootstrap -- --org "Heyjinie" --slug heyjinie --email you@heyjinie.com --name "Your Name"
   Remove-Item Env:DATABASE_URL
   ```

3. It prints a **temporary password once**. Sign in on the Vercel address with it; you're asked to choose a new password straight away. Then turn on two-step sign-in in **My profile**.
4. Running it again for the same organization is refused once it has an active Super Admin. Add everyone else from **Administration → Employees**.

## 5. Auto-deploy on every push

**Vercel:** automatic once the project is imported from GitHub.
- A push to `main` builds and goes live in **Production**.
- Pull requests get a **Preview** link. Previews call the same production API, which only accepts the production web address, so sign-in fails on preview links unless you add their address to `CORS_ORIGINS` too. Treat previews as visual checks.

**Railway:** automatic once the service is connected to the repo.
- **API service → Settings → Source:** branch **`main`**.
- Turn on **"Wait for CI"**, so Railway deploys only after the GitHub Actions CI run for that commit passes (lint, typecheck, tests, build). A broken push never reaches production.
- Each deploy runs migrations (`pnpm db:deploy`) before the new version starts. If the health check fails, the previous version keeps serving.

Day to day:

```powershell
git add -A
git commit -m "Describe the change"
git push      # Vercel and Railway deploy main automatically
```

## 6. After the first deploy: checklist

- [ ] `https://<api>/api/v1/health` shows `ok` (database and Redis `up`).
- [ ] Sign in on the web address with the bootstrap admin, and change the password.
- [ ] Open Team Chat or a board in two browsers: live updates arrive. This confirms the ticket-based connection.
- [ ] **Administration → Audit log:** the sign-in shows **your** IP address. If every entry shows the same Vercel or Railway IP, adjust `TRUST_PROXY_HOPS` (try `1` or `3`). Rate limits rely on the right IP.
- [ ] Turn on two-step sign-in for the admin account.
- [ ] Keep the GitHub repository **private**.

## Troubleshooting

| Problem | Likely cause |
| --- | --- |
| API deploy fails at "Invalid environment configuration" | A variable is missing or invalid. The log names it (never the value). Check `SESSION_SECRET` (32+ characters), `COOKIE_SECURE=true`, and `CORS_ORIGINS` (full `https://` URLs). |
| Sign-in page loads, but signing in says the server is unavailable | `API_ORIGIN` on Vercel is wrong or was set after the build. Fix it and redeploy. |
| Signed in, but chat or board updates don't arrive live | `NEXT_PUBLIC_SOCKET_ORIGIN` on Vercel, or `CORS_ORIGINS` on Railway, doesn't match the real addresses exactly. |
| `admin:bootstrap` can't connect | Use `DATABASE_PUBLIC_URL`, not the internal `DATABASE_URL`. |
