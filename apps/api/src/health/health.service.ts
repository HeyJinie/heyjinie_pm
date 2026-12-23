import { Inject, Injectable } from '@nestjs/common';
import type { DependencyHealth, HealthReport } from '@hey/shared-types';
import type Redis from 'ioredis';
import { APP_CONFIG, type AppConfig } from '../config/config.module';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS } from '../redis/redis.module';

const CHECK_TIMEOUT_MS = 2000;

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async check(): Promise<HealthReport> {
    const [database, redis] = await Promise.all([
      probe(() => this.prisma.$queryRaw`SELECT 1`),
      probe(() => this.pingRedis()),
    ]);

    return {
      status: database.status === 'up' && redis.status === 'up' ? 'ok' : 'degraded',
      version: this.config.APP_VERSION,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      dependencies: { database, redis },
      integrations: {
        githubConfigured: Boolean(this.config.GITHUB_APP_ID && this.config.GITHUB_WEBHOOK_SECRET),
        aiConfigured: Boolean(this.config.AI_API_KEY),
      },
    };
  }

  /**
   * The offline queue is disabled, so a command sent while the client is still
   * (re)connecting fails at once. Wait for "ready" first; the probe's timeout
   * bounds the wait.
   */
  private async pingRedis(): Promise<string> {
    if (this.redis.status !== 'ready') {
      await new Promise<void>((resolve, reject) => {
        const onReady = () => {
          clearTimeout(timer);
          resolve();
        };
        // Remove the listener on timeout so repeated checks during an outage
        // do not accumulate listeners.
        const timer = setTimeout(() => {
          this.redis.off('ready', onReady);
          reject(new Error('timed out'));
        }, CHECK_TIMEOUT_MS);
        this.redis.once('ready', onReady);
      });
    }
    return this.redis.ping();
  }
}

async function probe(fn: () => Promise<unknown>): Promise<DependencyHealth> {
  const started = performance.now();
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      fn(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timed out')), CHECK_TIMEOUT_MS);
      }),
    ]);
    return { status: 'up', latencyMs: Math.round(performance.now() - started) };
  } catch (error) {
    // Generic text only: driver messages can include hostnames or credentials.
    const reason =
      error instanceof Error && error.message === 'timed out' ? 'timed out' : 'unreachable';
    return { status: 'down', latencyMs: null, error: reason };
  } finally {
    clearTimeout(timer);
  }
}
