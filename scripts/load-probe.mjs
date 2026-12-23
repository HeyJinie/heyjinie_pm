#!/usr/bin/env node
/**
 * Tiny local load probe against GET /api/v1/health.
 * Usage: node scripts/load-probe.mjs [concurrency] [requests]
 */
const origin = process.env.API_ORIGIN ?? 'http://localhost:4000';
const concurrency = Number(process.argv[2] ?? 10);
const total = Number(process.argv[3] ?? 100);
const latencies = [];
let failed = 0;
let next = 0;

async function worker() {
  while (next < total) {
    next += 1;
    const started = performance.now();
    try {
      const response = await fetch(`${origin}/api/v1/health`);
      if (!response.ok && response.status !== 503) failed += 1;
    } catch {
      failed += 1;
    }
    latencies.push(performance.now() - started);
  }
}

await Promise.all(Array.from({ length: concurrency }, () => worker()));
latencies.sort((a, b) => a - b);
const pct = (p) =>
  latencies[Math.min(latencies.length - 1, Math.floor((p / 100) * latencies.length))];
console.log(
  JSON.stringify(
    {
      origin,
      concurrency,
      total,
      failed,
      p50Ms: Math.round(pct(50)),
      p95Ms: Math.round(pct(95)),
      maxMs: Math.round(latencies.at(-1) ?? 0),
    },
    null,
    2,
  ),
);
if (failed > 0) process.exit(1);
