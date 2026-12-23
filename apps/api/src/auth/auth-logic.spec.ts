import { redact } from '../audit/audit.service';
import { FREE_ATTEMPTS, lockoutDelayMs } from './login-attempts.service';
import { isSessionUsable, SESSION_IDLE_TIMEOUT_MS } from './session.service';
import { csrfTokenFor, generateToken, hashToken, safeEqual } from './tokens';

describe('lockoutDelayMs', () => {
  it('allows the first attempts freely', () => {
    for (let i = 0; i < FREE_ATTEMPTS; i += 1) expect(lockoutDelayMs(i)).toBe(0);
  });

  it('doubles from 30 seconds and caps at 15 minutes', () => {
    expect(lockoutDelayMs(5)).toBe(30_000);
    expect(lockoutDelayMs(6)).toBe(60_000);
    expect(lockoutDelayMs(7)).toBe(120_000);
    expect(lockoutDelayMs(50)).toBe(15 * 60_000);
  });
});

describe('tokens', () => {
  it('generates unique url-safe tokens with matching hashes', () => {
    const a = generateToken();
    const b = generateToken();
    expect(a.token).not.toBe(b.token);
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.tokenHash).toBe(hashToken(a.token));
    expect(a.tokenHash).not.toContain(a.token);
  });

  it('binds CSRF tokens to session and secret', () => {
    const secret = 's'.repeat(32);
    expect(csrfTokenFor('session-1', secret)).toBe(csrfTokenFor('session-1', secret));
    expect(csrfTokenFor('session-1', secret)).not.toBe(csrfTokenFor('session-2', secret));
    expect(csrfTokenFor('session-1', secret)).not.toBe(csrfTokenFor('session-1', 'x'.repeat(32)));
  });

  it('compares safely, including different lengths', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('isSessionUsable', () => {
  const now = new Date('2026-12-23T12:00:00Z');
  const base = {
    expiresAt: new Date(now.getTime() + 60_000),
    revokedAt: null,
    lastSeenAt: now,
    user: { status: 'ACTIVE', deletedAt: null },
  };

  it('accepts a live session', () => {
    expect(isSessionUsable(base, now)).toBe(true);
  });

  it.each([
    ['revoked', { revokedAt: now }],
    ['expired', { expiresAt: now }],
    ['idle too long', { lastSeenAt: new Date(now.getTime() - SESSION_IDLE_TIMEOUT_MS - 1) }],
    ['user deactivated', { user: { status: 'DEACTIVATED', deletedAt: null } }],
    ['user deleted', { user: { status: 'ACTIVE', deletedAt: now } }],
  ])('rejects a session that is %s', (_label, change) => {
    expect(isSessionUsable({ ...base, ...change }, now)).toBe(false);
  });
});

describe('redact', () => {
  it('drops sensitive keys at any depth and keeps the rest', () => {
    expect(
      redact({
        reason: 'bad_password',
        password: 'x',
        nested: { tokenHash: 'y', apiSecret: 'z', keep: 1 },
        sessionsRevoked: 2,
      }),
    ).toEqual({ reason: 'bad_password', nested: { keep: 1 }, sessionsRevoked: 2 });
  });
});
