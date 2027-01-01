const DAY_MS = 24 * 60 * 60 * 1000;

interface DatedSprint {
  id: string;
  startDate: string | null;
  endDate: string | null;
}

export interface TimelineBar {
  id: string;
  leftPct: number;
  widthPct: number;
}

export interface TimelineLayout {
  bars: TimelineBar[];
  /** Position of "today" along the range (0-100), or null when it falls outside. */
  todayPct: number | null;
  rangeStart: string | null;
  rangeEnd: string | null;
}

const toDay = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** Lays every dated sprint on one shared date range so they can be compared at a glance. */
export function timelineLayout(sprints: DatedSprint[], today: Date): TimelineLayout {
  const dated = sprints.filter(
    (sprint): sprint is DatedSprint & { startDate: string; endDate: string } =>
      Boolean(sprint.startDate && sprint.endDate),
  );
  if (dated.length === 0) return { bars: [], todayPct: null, rangeStart: null, rangeEnd: null };

  const start = Math.min(...dated.map((sprint) => toDay(sprint.startDate)));
  // An end date is inclusive, so the bar runs to the end of that day.
  const end = Math.max(...dated.map((sprint) => toDay(sprint.endDate))) + DAY_MS;
  const span = Math.max(end - start, DAY_MS);

  const bars = dated.map((sprint) => {
    const from = toDay(sprint.startDate);
    const to = Math.max(toDay(sprint.endDate) + DAY_MS, from + DAY_MS);
    return {
      id: sprint.id,
      leftPct: ((from - start) / span) * 100,
      widthPct: ((to - from) / span) * 100,
    };
  });

  const now = today.getTime();
  const todayPct = now >= start && now <= end ? ((now - start) / span) * 100 : null;
  return {
    bars,
    todayPct,
    rangeStart: new Date(start).toISOString().slice(0, 10),
    rangeEnd: new Date(end - DAY_MS).toISOString().slice(0, 10),
  };
}

export interface AssigneeShare {
  name: string;
  count: number;
  pct: number;
  unassigned: boolean;
}

/** Each person's share of a sprint's tickets, with the unassigned share last. */
export function assigneeShares(
  assignees: { name: string; total: number }[],
  unassigned: number,
  total: number,
): AssigneeShare[] {
  if (total === 0) return [];
  const shares = assignees.map((assignee) => ({
    name: assignee.name,
    count: assignee.total,
    pct: Math.round((assignee.total / total) * 100),
    unassigned: false,
  }));
  if (unassigned > 0) {
    shares.push({
      name: 'Unassigned',
      count: unassigned,
      pct: Math.round((unassigned / total) * 100),
      unassigned: true,
    });
  }
  return shares;
}
