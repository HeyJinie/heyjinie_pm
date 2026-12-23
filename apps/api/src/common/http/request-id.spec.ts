import type { IncomingMessage } from 'node:http';
import { resolveRequestId } from './request-id';

const req = (value?: string) =>
  ({ headers: value ? { 'x-request-id': value } : {} }) as IncomingMessage;

describe('resolveRequestId', () => {
  it('reuses a safe caller-supplied ID', () => {
    expect(resolveRequestId(req('trace-abc-12345'))).toBe('trace-abc-12345');
  });

  it.each(['short', 'has spaces in it', '<script>alert(1)</script>', 'x'.repeat(200)])(
    'replaces unsafe ID %p with a UUID',
    (value) => {
      expect(resolveRequestId(req(value))).toMatch(/^[0-9a-f-]{36}$/);
    },
  );

  it('generates a UUID when none is supplied', () => {
    expect(resolveRequestId(req())).toMatch(/^[0-9a-f-]{36}$/);
  });
});
