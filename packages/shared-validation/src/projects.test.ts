import { describe, expect, it } from 'vitest';
import { createProjectSchema, projectKeySchema } from './projects';

describe('projectKeySchema', () => {
  it('uppercases and accepts 2–10 alphanumeric characters', () => {
    expect(projectKeySchema.parse('hey')).toBe('HEY');
    expect(projectKeySchema.parse('JOBS')).toBe('JOBS');
  });

  it('rejects keys that are too short, too long or not alphanumeric', () => {
    expect(projectKeySchema.safeParse('A').success).toBe(false);
    expect(projectKeySchema.safeParse('ABCDEFGHIJK').success).toBe(false);
    expect(projectKeySchema.safeParse('HEY-1').success).toBe(false);
  });
});

describe('createProjectSchema', () => {
  it('requires a target end date on or after the start date', () => {
    const result = createProjectSchema.safeParse({
      name: 'Heyjinie',
      key: 'HEY',
      ownerId: '11111111-1111-4111-8111-111111111111',
      managerId: '11111111-1111-4111-8111-111111111111',
      startDate: '2026-06-01',
      targetEndDate: '2026-01-01',
    });
    expect(result.success).toBe(false);
  });
});
