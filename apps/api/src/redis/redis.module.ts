import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import Redis from 'ioredis';
import { APP_CONFIG, type AppConfig } from '../config/config.module';

export const REDIS = Symbol('REDIS');

@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): Redis => {
        const logger = new Logger('Redis');
        const client = new Redis(config.REDIS_URL, {
          // Fail fast instead of queueing commands while disconnected; callers
          // (health checks, later BullMQ) decide how to handle unavailability.
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
          retryStrategy: (attempt) => Math.min(attempt * 500, 5000),
        });
        let lastErrorLog = 0;
        client.on('error', (error: Error) => {
          // Reconnect loops emit an error per attempt; log at most every 30 seconds.
          const now = Date.now();
          if (now - lastErrorLog > 30_000) {
            lastErrorLog = now;
            logger.warn(`Redis unavailable: ${error.message}`);
          }
        });
        client.on('ready', () => logger.log('Redis connected'));
        return client;
      },
    },
  ],
  exports: [REDIS],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async onApplicationShutdown(): Promise<void> {
    if (this.redis.status === 'ready') await this.redis.quit();
    else this.redis.disconnect();
  }
}
