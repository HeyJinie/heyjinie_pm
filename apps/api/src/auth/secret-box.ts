/**
 * Encrypts small secrets at rest (TOTP seeds) with AES-256-GCM. The key is
 * derived from SESSION_SECRET with HKDF, so no extra configuration is needed;
 * rotating SESSION_SECRET means users re-enroll 2FA (documented).
 * Format: base64url(iv) . base64url(tag) . base64url(ciphertext)
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const INFO = 'heyjinie-pm:totp-secret:v1';

function keyFrom(appSecret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', appSecret, Buffer.alloc(0), INFO, 32));
}

export function encryptSecret(plain: Buffer, appSecret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(appSecret), iv);
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, data].map((b) => b.toString('base64url')).join('.');
}

export function decryptSecret(sealed: string, appSecret: string): Buffer {
  const [iv, tag, data] = sealed.split('.').map((part) => Buffer.from(part, 'base64url'));
  if (!iv || !tag || !data || iv.length !== 12 || tag.length !== 16) {
    throw new Error('Malformed sealed secret');
  }
  const decipher = createDecipheriv('aes-256-gcm', keyFrom(appSecret), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}
