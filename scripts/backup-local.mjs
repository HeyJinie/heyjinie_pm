#!/usr/bin/env node
/**
 * Local PostgreSQL backup. Writes a timestamped dump under backups/.
 * Requires Docker Compose services from `pnpm infra:up`.
 */
import { mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const stamp = new Date().toISOString().replaceAll(':', '').slice(0, 15);
const dir = resolve('backups');
mkdirSync(dir, { recursive: true });
const file = resolve(dir, `hey_pm-${stamp}.sql`);
const result = spawnSync(
  'docker',
  ['exec', 'hey-pm-postgres-1', 'pg_dump', '-U', 'hey', '-d', 'hey_pm', '--clean', '--if-exists'],
  { encoding: 'utf8' },
);
if (result.status !== 0) {
  console.error(result.stderr || 'pg_dump failed');
  process.exit(result.status ?? 1);
}
await import('node:fs/promises').then((fs) => fs.writeFile(file, result.stdout, 'utf8'));
console.log(`Wrote ${file}`);
