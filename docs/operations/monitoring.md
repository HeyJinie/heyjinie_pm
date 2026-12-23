# Monitoring

## Health endpoints

| Endpoint | Meaning |
| --- | --- |
| `GET /api/v1/health/live` | Process is running |
| `GET /api/v1/health` | PostgreSQL and Redis readiness. Returns 503 when either dependency is down |

The readiness payload also reports whether GitHub App credentials and the AI provider key are configured. Those flags do not fail the health check; local development can run without them.

## What to watch

- API error rate and p95 latency from reverse-proxy or process logs. Every response carries `X-Request-Id`.
- PostgreSQL connection saturation and slow queries.
- Redis availability. Rate limits fail open if Redis is down; queues pause until Redis returns.
- BullMQ queues: `hey-notifications`, `hey-github`, `hey-automation`. Failed jobs stay in the queue failed set.
- GitHub webhook `lastError` and `lastSyncAt` on the Integrations page.
- AI drafts fail closed with 503 when `AI_API_KEY` is unset.
- Backup age. Alert if the latest successful dump is older than 24 hours.

## Local probe

```bash
node scripts/load-probe.mjs 10 100
```

This measures health-check latency only. It is not a substitute for a production load test of authenticated ticket, chat and WebSocket traffic.

## Logs

The API uses structured pino logs. Cookies, passwords and tokens are redacted. Do not log GitHub private keys, webhook secrets or AI keys.
