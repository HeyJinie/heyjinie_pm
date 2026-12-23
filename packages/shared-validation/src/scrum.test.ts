import { describe, expect, it } from 'vitest';
import { completeSprintSchema, createSprintSchema, listBacklogQuerySchema } from './scrum';

describe('createSprintSchema', () => {
  it('rejects an end date before the start date', () => {
    const result = createSprintSchema.safeParse({
      name: 'Sprint 1',
      startDate: '2026-12-20',
      endDate: '2026-12-10',
    });
    expect(result.success).toBe(false);
  });
});

describe('completeSprintSchema', () => {
  it('requires a destination sprint when incomplete tickets move forward', () => {
    const result = completeSprintSchema.safeParse({ incompleteAction: 'next_sprint' });
    expect(result.success).toBe(false);
  });
});

describe('listBacklogQuerySchema', () => {
  it('defaults includeDone to false', () => {
    expect(listBacklogQuerySchema.parse({}).includeDone).toBe(false);
  });
});
