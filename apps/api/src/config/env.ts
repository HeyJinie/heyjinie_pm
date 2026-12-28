import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

const PLACEHOLDER_SECRET = 'replace-with-a-random-32-byte-secret-for-local-dev';

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    APP_VERSION: z.string().default('dev'),

    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    /**
     * Running as serverless functions (Vercel): no background workers, timers or
     * Socket.IO server; queued work runs inline. Set automatically by VERCEL.
     */
    SERVERLESS: booleanString.default(false),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.url())),
    WEB_APP_URL: z.url().default('http://localhost:3000'),
    /** Number of reverse-proxy hops to trust for client IPs (Nginx = 1). */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    SWAGGER_ENABLED: booleanString.optional(),
    /** Per-IP rate limits. Only test suites may turn this off. */
    RATE_LIMIT_ENABLED: booleanString.default(true),
    /**
     * Password-less sign-in from the login screen, for local testing only.
     * Off unless explicitly enabled; never allowed in production; limited to
     * the organization named by QUICK_LOGIN_ORGANIZATION (its slug).
     */
    QUICK_LOGIN_ENABLED: booleanString.default(false),
    // Blank (as in .env.example) means "not set".
    QUICK_LOGIN_ORGANIZATION: z
      .string()
      .trim()
      .max(100)
      .optional()
      .transform((value) => value || undefined),

    SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
    SESSION_COOKIE_NAME: z
      .string()
      .regex(/^[A-Za-z0-9_-]+$/)
      .default('hey_session'),
    SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
    COOKIE_SECURE: booleanString.default(false),

    DATABASE_URL: z.string().startsWith('postgresql://'),
    REDIS_URL: z.string().startsWith('redis'),

    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().default('us-east-1'),
    S3_BUCKET: z.string().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    S3_FORCE_PATH_STYLE: booleanString.default(true),

    /** smtp: real delivery (Mailpit locally). memory: captured in-process, tests only. */
    MAIL_TRANSPORT: z.enum(['smtp', 'memory']).default('smtp'),
    SMTP_HOST: z.string().default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    SMTP_SECURE: booleanString.default(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    MAIL_FROM: z.string().default('Heyjinie PM <no-reply@heyjinie.local>'),

    GITHUB_APP_ID: z.string().optional(),
    GITHUB_APP_SLUG: z.string().optional(),
    GITHUB_APP_PRIVATE_KEY: z.string().optional(),
    GITHUB_WEBHOOK_SECRET: z.string().optional(),

    AI_API_KEY: z.string().optional(),
    AI_API_URL: z.url().default('https://api.openai.com/v1'),
    AI_MODEL: z.string().default('gpt-4o-mini'),
    AI_DAILY_LIMIT: z.coerce.number().int().min(1).max(10_000).default(50),
  })
  .superRefine((env, ctx) => {
    if (env.QUICK_LOGIN_ENABLED && !env.QUICK_LOGIN_ORGANIZATION) {
      ctx.addIssue({
        code: 'custom',
        path: ['QUICK_LOGIN_ORGANIZATION'],
        message: 'Set the organization slug when QUICK_LOGIN_ENABLED=true',
      });
    }
    if (env.NODE_ENV !== 'production') return;
    if (env.QUICK_LOGIN_ENABLED) {
      ctx.addIssue({
        code: 'custom',
        path: ['QUICK_LOGIN_ENABLED'],
        message: 'Quick login (password-less sign-in) cannot be enabled in production',
      });
    }
    if (env.SESSION_SECRET === PLACEHOLDER_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['SESSION_SECRET'],
        message: 'The example SESSION_SECRET must not be used in production',
      });
    }
    if (!env.RATE_LIMIT_ENABLED) {
      ctx.addIssue({
        code: 'custom',
        path: ['RATE_LIMIT_ENABLED'],
        message: 'Rate limiting cannot be disabled in production',
      });
    }
    if (env.MAIL_TRANSPORT === 'memory') {
      ctx.addIssue({
        code: 'custom',
        path: ['MAIL_TRANSPORT'],
        message: 'MAIL_TRANSPORT=memory is for tests only',
      });
    }
    if (!env.COOKIE_SECURE) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be true in production',
      });
    }
  })
  .transform((env) => ({
    ...env,
    SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? env.NODE_ENV !== 'production',
  }));

export type AppEnv = z.infer<typeof envSchema>;

export class EnvValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment configuration:\n  - ${issues.join('\n  - ')}`);
    this.name = 'EnvValidationError';
  }
}

/**
 * Validates the environment at startup. Error messages name the variable and
 * the rule, never the value, so secrets do not end up in logs.
 */
export function parseEnv(source: NodeJS.ProcessEnv): AppEnv {
  // Hosting platforms (Railway, Render, Heroku-style) assign the port via PORT.
  const result = envSchema.safeParse({
    ...source,
    API_PORT: source.API_PORT ?? source.PORT,
    SERVERLESS: source.SERVERLESS ?? (source.VERCEL ? 'true' : undefined),
  });
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
    );
  }
  return result.data;
}

/**
 * Loads the repo-root .env for local development. Existing process variables
 * win, so CI and production can inject configuration directly.
 */
export function loadDotEnv(cwd = process.cwd()): void {
  for (const candidate of [resolve(cwd, '.env'), resolve(cwd, '../../.env')]) {
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      return;
    }
  }
}
