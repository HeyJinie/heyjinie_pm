#!/usr/bin/env node
/**
 * Restore a local dump created by scripts/backup-local.mjs.
 * Usage: node scripts/restore-local.mjs backups/hey_pm-YYYYMMDDTHHMM.sql
 */
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const file = process.argv[2];
if (!file) {
  console.error('Pass the dump file path.');
  process.exit(1);
}
const sql = readFileSync(resolve(file), 'utf8');
const result = spawnSync(
  'docker',
  ['exec', '-i', 'hey-pm-postgres-1', 'psql', '-U', 'hey', '-d', 'hey_pm'],
  { input: sql, encoding: 'utf8' },
);
if (result.status !== 0) {
  console.error(result.stderr || 'restore failed');
  process.exit(result.status ?? 1);
}
console.log(`Restored ${file}`);
