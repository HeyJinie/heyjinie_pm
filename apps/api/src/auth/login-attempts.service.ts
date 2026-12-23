import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS } from '../redis/redis.module';

export const FREE_ATTEMPTS = 5;
const BASE_DELAY_MS = 30_000;
const MAX_DELAY_MS = 15 * 60_000;
const COUNTER_WINDOW_MS = 60 * 60_000;

/**
 * Delay after the Nth consecutive failure. No delay for the first FREE_ATTEMPTS,
 * then 30s, 60s, 2m, ... capped at 15m. Accounts are never locked permanently,
 * so an attacker cannot lock real users out (docs/architecture/authentication.md).
 */
export function lockoutDelayMs(failures: number): number {
  if (failures < FREE_ATTEMPTS) return 0;
  return Math.min(BASE_DELAY_MS * 2 ** (failures - FREE_ATTEMPTS), MAX_DELAY_MS);
}

/**
 * Per-account login backoff in Redis, keyed by normalized email (known or not,
 * so responses never reveal whether an account exists). Fails open if Redis
 * is unavailable: per-IP throttling still applies.
 */
@Injectable()
export class LoginAttemptsService {
  private readonly logger = new Logger(LoginAttemptsService.name);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Milliseconds the caller must wait before another attempt; 0 if allowed. */
  async retryAfterMs(email: string): Promise<number> {
    try {
      const ttl = await this.redis.pttl(lockKey(email));
      return ttl > 0 ? ttl : 0;
    } catch (error) {
      this.warn(error);
      return 0;
    }
  }

  async recordFailure(email: string): Promise<void> {
    try {
      const failures = await this.redis
        .multi()
        .incr(countKey(email))
        .pexpire(countKey(email), COUNTER_WINDOW_MS)
        .exec();
      const count = Number(failures?.[0]?.[1] ?? 0);
      const delay = lockoutDelayMs(count);
      if (delay > 0) await this.redis.set(lockKey(email), '1', 'PX', delay);
    } catch (error) {
      this.warn(error);
    }
  }

  async reset(email: string): Promise<void> {
    try {
      await this.redis.del(countKey(email), lockKey(email));
    } catch (error) {
      this.warn(error);
    }
  }

  private warn(error: unknown): void {
    this.logger.warn(
      `Login backoff unavailable: ${error instanceof Error ? error.message : 'unknown'}`,
    );
  }
}

const countKey = (email: string) => `auth:login-fail:${email}`;
const lockKey = (email: string) => `auth:login-lock:${email}`;
