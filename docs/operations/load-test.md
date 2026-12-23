# Load test notes

PRD 11.4 asks for API, database, WebSocket, queue and upload measurements.

## Local probe

`node scripts/load-probe.mjs` hits `GET /api/v1/health` with a small concurrency. Record p50, p95 and failures.

## What a full run still needs

- Authenticated ticket list and board reads at expected staff concurrency.
- Chat message throughput on one channel.
- Socket.IO connection count with the Redis adapter.
- Queue depth while GitHub events and notification emails drain.
- Attachment upload throughput against SeaweedFS or the production bucket.

Run the full set on staging with production-like data before launch. The local probe only proves the health path stays responsive.
