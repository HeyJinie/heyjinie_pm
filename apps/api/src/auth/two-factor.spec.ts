/**
 * TDD spec for optional TOTP two-factor sign-in (P1-10), written before the
 * implementation. Reference values come from RFC 6238 Appendix B (SHA-1
 * secret "12345678901234567890"), truncated to the 6 digits authenticator
 * apps show.
 */
import { decryptSecret, encryptSecret } from './secret-box';
import {
  base32Decode,
  base32Encode,
  generateRecoveryCodes,
  generateTotpSecret,
  normalizeRecoveryCode,
  otpauthUrl,
  totpAt,
  verifyTotp,
} from './totp';

const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii');
const at = (seconds: number) => new Date(seconds * 1000);

describe('base32', () => {
  it('round-trips bytes the way authenticator apps expect (RFC 4648, no padding)', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Decode('MZXW6YTBOI').toString()).toBe('foobar');
  });

  it('ignores spaces and lower case when decoding user input', () => {
    expect(base32Decode('mzxw 6ytb oi').toString()).toBe('foobar');
  });

  it('rejects characters outside the alphabet', () => {
    expect(() => base32Decode('MZXW1!')).toThrow();
  });
});

describe('totpAt (RFC 6238, SHA-1, 30 s, 6 digits)', () => {
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
    [20000000000, '353130'],
  ])('at %i seconds → %s', (seconds, code) => {
    expect(totpAt(RFC_SECRET, at(seconds))).toBe(code);
  });
});

describe('verifyTotp', () => {
  const now = at(1111111111);
  const code = totpAt(RFC_SECRET, now);

  it('accepts the current code and returns its time step', () => {
    expect(verifyTotp(RFC_SECRET, code, { now })).toEqual({
      ok: true,
      step: Math.floor(1111111111 / 30),
    });
  });

  it('accepts one step of clock drift either way, not more', () => {
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, at(1111111111 - 30)), { now }).ok).toBe(true);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, at(1111111111 + 30)), { now }).ok).toBe(true);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, at(1111111111 - 90)), { now }).ok).toBe(false);
  });

  it('refuses a code from a step already used (replay)', () => {
    const step = Math.floor(1111111111 / 30);
    expect(verifyTotp(RFC_SECRET, code, { now, lastUsedStep: step }).ok).toBe(false);
    expect(verifyTotp(RFC_SECRET, code, { now, lastUsedStep: step - 1 }).ok).toBe(true);
  });

  it.each(['', '12345', '1234567', 'abcdef', '28 70 82x'])('rejects malformed code %p', (bad) => {
    expect(verifyTotp(RFC_SECRET, bad, { now }).ok).toBe(false);
  });

  it('tolerates spaces in an otherwise valid code', () => {
    expect(verifyTotp(RFC_SECRET, `${code.slice(0, 3)} ${code.slice(3)}`, { now }).ok).toBe(true);
  });
});

describe('secrets and setup', () => {
  it('generates 20-byte random secrets', () => {
    const a = generateTotpSecret();
    const b = generateTotpSecret();
    expect(a).toHaveLength(20);
    expect(a.equals(b)).toBe(false);
  });

  it('builds an otpauth:// URL for QR codes, with issuer and account', () => {
    const url = new URL(otpauthUrl(RFC_SECRET, 'moeed@heyjinie.com', 'Heyjinie PM'));
    expect(url.protocol).toBe('otpauth:');
    expect(url.host).toBe('totp');
    expect(decodeURIComponent(url.pathname)).toBe('/Heyjinie PM:moeed@heyjinie.com');
    expect(url.searchParams.get('secret')).toBe(base32Encode(RFC_SECRET));
    expect(url.searchParams.get('issuer')).toBe('Heyjinie PM');
    expect(url.searchParams.get('digits')).toBe('6');
    expect(url.searchParams.get('period')).toBe('30');
  });

  it('generates 10 distinct, readable recovery codes', () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[a-z2-9]{5}-[a-z2-9]{5}$/);
  });

  it('normalizes recovery codes typed by a person', () => {
    expect(normalizeRecoveryCode(' ABCDE-fghij ')).toBe('abcdefghij');
    expect(normalizeRecoveryCode('abcde fghij')).toBe('abcdefghij');
  });
});

describe('secret box (TOTP secrets encrypted at rest)', () => {
  const key = 'k'.repeat(40);

  it('round-trips and never stores the plain secret', () => {
    const sealed = encryptSecret(RFC_SECRET, key);
    expect(sealed).not.toContain(base32Encode(RFC_SECRET));
    expect(decryptSecret(sealed, key).equals(RFC_SECRET)).toBe(true);
  });

  it('uses a fresh nonce each time', () => {
    expect(encryptSecret(RFC_SECRET, key)).not.toBe(encryptSecret(RFC_SECRET, key));
  });

  it('fails on a wrong key or tampered data', () => {
    const sealed = encryptSecret(RFC_SECRET, key);
    expect(() => decryptSecret(sealed, 'x'.repeat(40))).toThrow();
    const tampered = sealed.slice(0, -2) + (sealed.endsWith('A') ? 'BB' : 'AA');
    expect(() => decryptSecret(tampered, key)).toThrow();
  });
});
