import { describe, expect, it } from 'vitest';
import { createTicketSchema, transitionTicketSchema } from './tickets';

describe('createTicketSchema', () => {
  it('requires a title and defaults type and priority', () => {
    const parsed = createTicketSchema.parse({ title: '  Login bug  ' });
    expect(parsed).toMatchObject({ title: 'Login bug', type: 'TASK', priority: 'MEDIUM' });
  });

  it('rejects an empty title', () => {
    expect(createTicketSchema.safeParse({ title: '   ' }).success).toBe(false);
  });
});

describe('transitionTicketSchema', () => {
  it('requires a destination status', () => {
    expect(transitionTicketSchema.safeParse({}).success).toBe(false);
  });
});
