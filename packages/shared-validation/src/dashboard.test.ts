import { describe, expect, it } from 'vitest';
import { listAuditLogsQuerySchema, myWorkQuerySchema } from './dashboard';

describe('myWorkQuerySchema', () => {
  it('defaults to assigned work and hides done tickets', () => {
    expect(myWorkQuerySchema.parse({})).toMatchObject({
      tab: 'assigned',
      includeDone: false,
      page: 1,
    });
  });

  it('accepts watching and includeDone', () => {
    expect(myWorkQuerySchema.parse({ tab: 'watching', includeDone: 'true' })).toMatchObject({
      tab: 'watching',
      includeDone: true,
    });
  });
});

describe('listAuditLogsQuerySchema', () => {
  it('defaults to newest first', () => {
    expect(listAuditLogsQuerySchema.parse({}).sort).toEqual({
      field: 'createdAt',
      direction: 'desc',
    });
  });
});
