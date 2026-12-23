import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Response } from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { loadDotEnv } from '../src/config/env';

/** Boots the real AppModule with the production HTTP pipeline. */
export async function createTestApp(extraModules: unknown[] = []): Promise<NestExpressApplication> {
  loadDotEnv();
  process.env.LOG_LEVEL = 'silent';
  if (process.env.NODE_ENV === 'development') process.env.NODE_ENV = 'test';
  process.env.MAIL_TRANSPORT = 'memory';
  process.env.RATE_LIMIT_ENABLED = 'false';
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, ...(extraModules as [])],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bufferLogs: true });
  configureApp(app);
  await app.init();
  return app;
}

/** Parses Set-Cookie headers into name → { value, attributes }. */
export function parseSetCookies(res: Response): Record<string, { value: string; attrs: string }> {
  const header = res.headers['set-cookie'] as unknown as string[] | string | undefined;
  const list = Array.isArray(header) ? header : header ? [header] : [];
  const out: Record<string, { value: string; attrs: string }> = {};
  for (const line of list) {
    const [pair = '', ...attrs] = line.split(';');
    const index = pair.indexOf('=');
    out[pair.slice(0, index).trim()] = {
      value: decodeURIComponent(pair.slice(index + 1)),
      attrs: attrs.join(';').trim(),
    };
  }
  return out;
}

/** Cookie header and CSRF header for an authenticated client, from a login response. */
export function authHeaders(loginRes: Response): { Cookie: string; 'X-CSRF-Token': string } {
  const cookies = parseSetCookies(loginRes);
  const session = cookies.hey_session?.value ?? '';
  const csrf = cookies.hey_csrf?.value ?? '';
  return { Cookie: `hey_session=${session}; hey_csrf=${csrf}`, 'X-CSRF-Token': csrf };
}

export const uniqueSuffix = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
