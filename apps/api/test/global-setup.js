/**
 * Runs once before the e2e suite. Points tests at a dedicated database
 * (<name>_test) so they never touch development data, then applies all
 * migrations to it. Prisma creates the database if it does not exist.
 */
const { execSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const { resolve } = require('node:path');

module.exports = async function globalSetup() {
  const root = resolve(__dirname, '../../..');
  const envFile = resolve(root, '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const source = process.env.DATABASE_URL;
  if (!source) throw new Error('DATABASE_URL is required for e2e tests');

  const url = new URL(source);
  const dbName = url.pathname.replace(/^\//, '');
  if (!dbName.endsWith('_test')) url.pathname = `/${dbName}_test`;
  process.env.DATABASE_URL = url.toString();

  execSync('pnpm exec prisma migrate deploy', {
    cwd: root,
    stdio: 'pipe',
    env: { ...process.env, DATABASE_URL: url.toString() },
  });
};
