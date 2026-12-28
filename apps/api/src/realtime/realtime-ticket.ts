/**
 * Short-lived tickets for opening the live connection (Socket.IO).
 *
 * In production the web app and the API are on different domains (Vercel and
 * Railway), so the browser's session cookie never reaches the socket server.
 * The browser asks for a ticket through the web proxy (cookie + CSRF), then
 * passes it in the Socket.IO handshake. The ticket names the session, so the
 * session is still checked live (revoked or expired sessions are refused).
 *
 * Format: base64url(JSON { sid, exp }) "." base64url(HMAC-SHA256)
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export const REALTIME_TICKET_TTL_MS = 60_000;

const sign = (payload: string, secret: string) =>
  createHmac('sha256', secret).update(`realtime-ticket:${payload}`).digest('base64url');

export function issueRealtimeTicket(
  sessionId: string,
  secret: string,
  now = new Date(),
): { ticket: string; expiresAt: Date } {
  const expiresAt = new Date(now.getTime() + REALTIME_TICKET_TTL_MS);
  const payload = Buffer.from(
    JSON.stringify({ sid: sessionId, exp: expiresAt.getTime() }),
  ).toString('base64url');
  return { ticket: `${payload}.${sign(payload, secret)}`, expiresAt };
}

/** The session ID if the ticket is genuine and unexpired, otherwise null. */
export function verifyRealtimeTicket(
  ticket: unknown,
  secret: string,
  now = new Date(),
): string | null {
  if (typeof ticket !== 'string' || ticket.length > 512) return null;
  const parts = ticket.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [payload, signature] = parts as [string, string];

  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sid?: unknown;
      exp?: unknown;
    };
    if (typeof data.sid !== 'string' || typeof data.exp !== 'number') return null;
    return data.exp > now.getTime() ? data.sid : null;
  } catch {
    return null;
  }
}
