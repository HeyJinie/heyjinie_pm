/**
 * TDD spec (written before the implementation): short-lived tickets that let
 * the browser open the live connection (Socket.IO) on the API's own domain.
 * In production the web app (Vercel) and the API (Railway) are on different
 * domains, so the session cookie cannot reach the socket server directly.
 */
import {
  REALTIME_TICKET_TTL_MS,
  issueRealtimeTicket,
  verifyRealtimeTicket,
} from './realtime-ticket';

const SECRET = 's'.repeat(40);
const SESSION = '0b6f2a9e-5d1c-4c2e-9a4f-2f6a1c3e5b7d';
const NOW = new Date('2026-12-28T10:00:00Z');

describe('realtime tickets', () => {
  it('round-trips the session ID before it expires', () => {
    const { ticket, expiresAt } = issueRealtimeTicket(SESSION, SECRET, NOW);
    expect(expiresAt.getTime() - NOW.getTime()).toBe(REALTIME_TICKET_TTL_MS);
    expect(verifyRealtimeTicket(ticket, SECRET, new Date(NOW.getTime() + 30_000))).toBe(SESSION);
  });

  it('lasts about a minute, not longer', () => {
    expect(REALTIME_TICKET_TTL_MS).toBeLessThanOrEqual(60_000);
    const { ticket } = issueRealtimeTicket(SESSION, SECRET, NOW);
    expect(
      verifyRealtimeTicket(ticket, SECRET, new Date(NOW.getTime() + REALTIME_TICKET_TTL_MS + 1)),
    ).toBeNull();
  });

  it('rejects a ticket signed with another secret', () => {
    const { ticket } = issueRealtimeTicket(SESSION, SECRET, NOW);
    expect(verifyRealtimeTicket(ticket, 'x'.repeat(40), NOW)).toBeNull();
  });

  it('rejects a tampered payload', () => {
    const { ticket } = issueRealtimeTicket(SESSION, SECRET, NOW);
    const [, signature] = ticket.split('.');
    const forged = Buffer.from(
      JSON.stringify({ sid: 'someone-else', exp: NOW.getTime() + 60_000 }),
    ).toString('base64url');
    expect(verifyRealtimeTicket(`${forged}.${signature}`, SECRET, NOW)).toBeNull();
  });

  it.each([
    '',
    'nonsense',
    'a.b.c',
    '.',
    'eyJ9.',
    42 as unknown as string,
    undefined as unknown as string,
  ])('rejects malformed input %p', (bad) => {
    expect(verifyRealtimeTicket(bad, SECRET, NOW)).toBeNull();
  });

  it('does not contain the session cookie value or the secret', () => {
    const { ticket } = issueRealtimeTicket(SESSION, SECRET, NOW);
    expect(ticket).not.toContain(SECRET);
  });
});
