import { EnvValidationError, parseEnv } from './env';

const base = {
  SESSION_SECRET: 'a'.repeat(40),
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
};

describe('parseEnv', () => {
  it('applies defaults for a minimal development environment', () => {
    const env = parseEnv(base);
    expect(env.NODE_ENV).toBe('development');
    expect(env.API_PORT).toBe(4000);
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:3000']);
    expect(env.SWAGGER_ENABLED).toBe(true);
    expect(env.COOKIE_SECURE).toBe(false);
  });

  it('splits CORS origins', () => {
    const env = parseEnv({ ...base, CORS_ORIGINS: 'http://a.test, https://b.test' });
    expect(env.CORS_ORIGINS).toEqual(['http://a.test', 'https://b.test']);
  });

  it('rejects missing required variables without echoing values', () => {
    expect(() => parseEnv({ SESSION_SECRET: 'short-secret-value' })).toThrow(EnvValidationError);
    try {
      parseEnv({ SESSION_SECRET: 'short-secret-value' });
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain('SESSION_SECRET');
      expect(message).toContain('DATABASE_URL');
      expect(message).not.toContain('short-secret-value');
    }
  });

  it('enforces production safety rules', () => {
    expect(() =>
      parseEnv({
        ...base,
        NODE_ENV: 'production',
        SESSION_SECRET: 'replace-with-a-random-32-byte-secret-for-local-dev',
      }),
    ).toThrow(/SESSION_SECRET.*COOKIE_SECURE/s);
  });

  it('disables Swagger by default in production', () => {
    const env = parseEnv({ ...base, NODE_ENV: 'production', COOKIE_SECURE: 'true' });
    expect(env.SWAGGER_ENABLED).toBe(false);
  });
});
