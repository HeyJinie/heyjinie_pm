import { describe, expect, it } from 'vitest';
import { paginationQuerySchema, toSkipTake, MAX_PAGE_SIZE } from './pagination';
import { emailSchema, timezoneSchema, durationMinutesSchema } from './primitives';
import { zodIssuesToDetails } from './errors';

const schema = paginationQuerySchema({
  sortableFields: ['updatedAt', 'createdAt', 'title'],
  defaultSort: { field: 'updatedAt', direction: 'desc' },
});

describe('paginationQuerySchema', () => {
  it('applies defaults', () => {
    expect(schema.parse({})).toEqual({
      page: 1,
      pageSize: 25,
      sort: { field: 'updatedAt', direction: 'desc' },
    });
  });

  it('coerces query-string numbers and parses sort', () => {
    expect(schema.parse({ page: '3', pageSize: '10', sort: 'title:asc' })).toEqual({
      page: 3,
      pageSize: 10,
      sort: { field: 'title', direction: 'asc' },
    });
  });

  it('defaults sort direction to asc', () => {
    expect(schema.parse({ sort: 'createdAt' }).sort).toEqual({
      field: 'createdAt',
      direction: 'asc',
    });
  });

  it.each([
    ['unknown field', { sort: 'passwordHash:asc' }],
    ['bad direction', { sort: 'title:up' }],
    ['extra segment', { sort: 'title:asc:x' }],
    ['page below 1', { page: '0' }],
    ['page size above max', { pageSize: String(MAX_PAGE_SIZE + 1) }],
    ['fractional page', { page: '1.5' }],
  ])('rejects %s', (_label, input) => {
    expect(schema.safeParse(input).success).toBe(false);
  });
});

describe('toSkipTake', () => {
  it('converts pages to offsets', () => {
    expect(toSkipTake({ page: 1, pageSize: 25 })).toEqual({ skip: 0, take: 25 });
    expect(toSkipTake({ page: 4, pageSize: 10 })).toEqual({ skip: 30, take: 10 });
  });
});

describe('primitives', () => {
  it('normalizes email', () => {
    expect(emailSchema.parse('  Moeed@Example.COM ')).toBe('moeed@example.com');
    expect(emailSchema.safeParse('not-an-email').success).toBe(false);
  });

  it('validates IANA timezones', () => {
    expect(timezoneSchema.safeParse('Asia/Karachi').success).toBe(true);
    expect(timezoneSchema.safeParse('Mars/Olympus').success).toBe(false);
  });

  it('accepts only integer minutes', () => {
    expect(durationMinutesSchema.safeParse(90).success).toBe(true);
    expect(durationMinutesSchema.safeParse(1.5).success).toBe(false);
    expect(durationMinutesSchema.safeParse(-1).success).toBe(false);
  });
});

describe('zodIssuesToDetails', () => {
  it('produces dot paths', () => {
    const result = schema.safeParse({ pageSize: '0' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(zodIssuesToDetails(result.error)[0]?.path).toBe('pageSize');
    }
  });
});
