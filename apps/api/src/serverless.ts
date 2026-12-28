import 'reflect-metadata';
import { once } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type Redis from 'ioredis';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { EnvValidationError, loadDotEnv, parseEnv } from './config/env';
import { REDIS } from './redis/redis.module';

type RequestListener = (req: IncomingMessage, res: ServerResponse) => void;

let application: NestExpressApplication | null = null;

const REDIS_READY_WAIT_MS = 3_000;

/**
 * Entry point for Vercel: the same Nest application as main.ts, but exported
 * as a request handler instead of listening on a port. The app is created once
 * per function instance and reused by later requests.
 */
async function createListener(): Promise<RequestListener> {
  loadDotEnv();
  try {
    parseEnv(process.env);
  } catch (error) {
    if (error instanceof EnvValidationError) console.error(error.message);
    throw error;
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  application = app;
  configureApp(app);
  await app.init();

  // Commands fail fast while Redis is still connecting, so give a cold start a
  // moment to finish connecting before the first request uses it.
  const redis = app.get<Redis>(REDIS);
  if (redis.status !== 'ready') {
    await Promise.race([
      once(redis, 'ready'),
      new Promise((resolve) => setTimeout(resolve, REDIS_READY_WAIT_MS)),
    ]).catch(() => undefined);
  }

  return app.getHttpAdapter().getInstance() as RequestListener;
}

let listener: Promise<RequestListener> | null = null;

export async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    listener ??= createListener();
    (await listener)(req, res);
  } catch (error) {
    listener = null; // let the next request try a fresh start
    console.error('API failed to start', error instanceof Error ? error.message : error);
    res.statusCode = 503;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ error: { code: 'unavailable', message: 'API is starting up' } }));
  }
}

/** Closes the cached app (database and Redis connections). Used by tests. */
export async function shutdown(): Promise<void> {
  const current = application;
  application = null;
  listener = null;
  await current?.close();
}
