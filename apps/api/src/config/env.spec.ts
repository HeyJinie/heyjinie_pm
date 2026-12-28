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

/**
 * TDD spec for the quick-login change (written before the implementation).
 * Quick login signs people in without a password, so it must be explicitly
 * switched on, tied to one organization, and impossible in production.
 */
describe('parseEnv: quick login', () => {
  const prod = { ...base, NODE_ENV: 'production', COOKIE_SECURE: 'true' };

  it('is off by default, in every environment', () => {
    expect(parseEnv(base).QUICK_LOGIN_ENABLED).toBe(false);
    expect(parseEnv({ ...base, NODE_ENV: 'test' }).QUICK_LOGIN_ENABLED).toBe(false);
    expect(parseEnv(prod).QUICK_LOGIN_ENABLED).toBe(false);
  });

  it('turns on only with an explicit flag and an organization slug', () => {
    const env = parseEnv({
      ...base,
      QUICK_LOGIN_ENABLED: 'true',
      QUICK_LOGIN_ORGANIZATION: 'internal-company',
    });
    expect(env.QUICK_LOGIN_ENABLED).toBe(true);
    expect(env.QUICK_LOGIN_ORGANIZATION).toBe('internal-company');
  });

  it('requires an organization when switched on', () => {
    expect(() => parseEnv({ ...base, QUICK_LOGIN_ENABLED: 'true' })).toThrow(
      /QUICK_LOGIN_ORGANIZATION/,
    );
  });

  it('refuses to start in production with quick login on', () => {
    expect(() =>
      parseEnv({
        ...prod,
        QUICK_LOGIN_ENABLED: 'true',
        QUICK_LOGIN_ORGANIZATION: 'internal-company',
      }),
    ).toThrow(/QUICK_LOGIN_ENABLED/);
  });

  it('accepts .env.example as copied: off, with a blank organization', () => {
    const env = parseEnv({ ...base, QUICK_LOGIN_ENABLED: 'false', QUICK_LOGIN_ORGANIZATION: '' });
    expect(env.QUICK_LOGIN_ENABLED).toBe(false);
    expect(env.QUICK_LOGIN_ORGANIZATION).toBeUndefined();
  });

  it('rejects values other than true/false', () => {
    expect(() => parseEnv({ ...base, QUICK_LOGIN_ENABLED: 'yes' })).toThrow(/QUICK_LOGIN_ENABLED/);
  });
});

/** TDD spec: hosting platforms such as Render tell the app its port via PORT. */
describe('parseEnv: port', () => {
  it('uses PORT when API_PORT is not set', () => {
    expect(parseEnv({ ...base, PORT: '8080' }).API_PORT).toBe(8080);
  });

  it('prefers API_PORT when both are set', () => {
    expect(parseEnv({ ...base, PORT: '8080', API_PORT: '4100' }).API_PORT).toBe(4100);
  });

  it('defaults to 4000 locally', () => {
    expect(parseEnv(base).API_PORT).toBe(4000);
  });
});

/** TDD spec: on Vercel the API runs as short-lived functions (no workers or sockets). */
describe('parseEnv: serverless mode', () => {
  it('is off by default', () => {
    expect(parseEnv(base).SERVERLESS).toBe(false);
  });

  it('turns on when Vercel sets VERCEL', () => {
    expect(parseEnv({ ...base, VERCEL: '1' }).SERVERLESS).toBe(true);
  });

  it('can be turned on explicitly', () => {
    expect(parseEnv({ ...base, SERVERLESS: 'true' }).SERVERLESS).toBe(true);
  });

  it('lets an explicit SERVERLESS=false win over VERCEL', () => {
    expect(parseEnv({ ...base, VERCEL: '1', SERVERLESS: 'false' }).SERVERLESS).toBe(false);
  });
});
