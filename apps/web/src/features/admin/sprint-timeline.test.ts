import { describe, expect, it } from 'vitest';
import { assigneeShares, timelineLayout } from './sprint-timeline';

describe('timelineLayout', () => {
  const sprints = [
    { id: 'a', startDate: '2027-01-01', endDate: '2027-01-10' },
    { id: 'b', startDate: '2027-01-11', endDate: '2027-01-20' },
    { id: 'c', startDate: null, endDate: null },
  ];

  it('places sprints along one shared date range and skips undated ones', () => {
    const layout = timelineLayout(sprints, new Date('2027-01-06T12:00:00Z'));
    expect(layout.bars.map((bar) => bar.id)).toEqual(['a', 'b']);
    expect(layout.bars[0]).toMatchObject({ leftPct: 0 });
    expect(layout.bars[0]!.widthPct).toBeCloseTo(50, 0);
    expect(layout.bars[1]!.leftPct).toBeCloseTo(50, 0);
    expect(layout.bars[1]!.leftPct + layout.bars[1]!.widthPct).toBeCloseTo(100, 0);
    expect(layout.todayPct).toBeGreaterThan(20);
    expect(layout.todayPct).toBeLessThan(35);
  });

  it('hides the today marker when today is outside the range', () => {
    expect(timelineLayout(sprints, new Date('2028-01-01')).todayPct).toBeNull();
  });

  it('returns no bars when no sprint has dates', () => {
    expect(timelineLayout([{ id: 'x', startDate: null, endDate: null }], new Date()).bars).toEqual(
      [],
    );
  });
});

describe('assigneeShares', () => {
  it('turns ticket counts into percentages of the sprint, with unassigned last', () => {
    const shares = assigneeShares(
      [
        { name: 'Ann', total: 3 },
        { name: 'Bo', total: 1 },
      ],
      4,
      10,
    );
    expect(shares.map((share) => [share.name, share.pct])).toEqual([
      ['Ann', 30],
      ['Bo', 10],
      ['Unassigned', 40],
    ]);
  });

  it('is empty for a sprint with no tickets', () => {
    expect(assigneeShares([], 0, 0)).toEqual([]);
  });
});
