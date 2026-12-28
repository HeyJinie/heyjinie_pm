/**
 * TDD spec: the API also runs as a Vercel function. The handler must boot the
 * real application on the first request, reuse it afterwards, and apply the
 * same HTTP pipeline (prefix, envelope, CORS, security headers) as main.ts.
 */
import 'reflect-metadata';
import request from 'supertest';
import { loadDotEnv } from '../src/config/env';
import { handler, shutdown } from '../src/serverless';

describe('Serverless handler (Vercel)', () => {
  beforeAll(() => {
    loadDotEnv();
    process.env.VERCEL = '1';
    process.env.LOG_LEVEL = 'silent';
    process.env.MAIL_TRANSPORT = 'memory';
    process.env.RATE_LIMIT_ENABLED = 'false';
    process.env.CORS_ORIGINS = 'https://web.example';
    if (process.env.NODE_ENV === 'development') process.env.NODE_ENV = 'test';
  });

  afterAll(async () => {
    await shutdown();
    delete process.env.VERCEL;
  });

  it('boots on the first request and answers the health check', async () => {
    const res = await request(handler).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
  }, 60_000);

  it('serves a second request from the same app instance', async () => {
    const res = await request(handler).get('/api/v1/health');
    expect(res.status).toBe(200);
  });

  it('uses the API error envelope and refuses unauthenticated access', async () => {
    const res = await request(handler).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error).toBeDefined();
  });

  it('applies security headers and CORS for the configured web origin only', async () => {
    const allowed = await request(handler)
      .options('/api/v1/auth/login')
      .set('Origin', 'https://web.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(allowed.headers['access-control-allow-origin']).toBe('https://web.example');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const blocked = await request(handler)
      .options('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();

    const res = await request(handler).get('/api/v1/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
