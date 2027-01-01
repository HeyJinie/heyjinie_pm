'use client';

import type { SprintOverview, SprintOverviewItem } from '@hey/shared-types';
import { QueryState } from '@/components/states/query-state';
import { EmptyState } from '@/components/states/states';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { UserAvatar } from '@/features/people/user-avatar';
import { formatDate } from '@/lib/datetime';
import { cn } from '@/lib/utils';
import { useSprintOverview } from './sprint-overview-api';
import { assigneeShares, timelineLayout } from './sprint-timeline';

/** One colour per person, stable within the page. Unassigned is always grey. */
const PERSON_COLORS = [
  '#2563eb',
  '#16a34a',
  '#d97706',
  '#9333ea',
  '#0891b2',
  '#dc2626',
  '#4f46e5',
  '#65a30d',
];
const UNASSIGNED_COLOR = '#9ca3af';

const STATUS_STYLE: Record<SprintOverviewItem['status'], { label: string; bar: string }> = {
  ACTIVE: { label: 'Active', bar: 'bg-primary' },
  PLANNED: { label: 'Planned', bar: 'bg-slate-400' },
  COMPLETED: { label: 'Completed', bar: 'bg-emerald-600' },
};

function personColors(data: SprintOverview): Map<string, string> {
  const colors = new Map<string, string>();
  for (const sprint of data.sprints) {
    for (const assignee of sprint.assignees) {
      if (!colors.has(assignee.user.id)) {
        colors.set(assignee.user.id, PERSON_COLORS[colors.size % PERSON_COLORS.length]!);
      }
    }
  }
  return colors;
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
    </Card>
  );
}

function Timeline({ sprints }: { sprints: SprintOverviewItem[] }) {
  const layout = timelineLayout(sprints, new Date());
  const byId = new Map(sprints.map((sprint) => [sprint.id, sprint]));
  if (layout.bars.length === 0) {
    return (
      <p className="p-4 text-sm text-muted-foreground">
        Give a sprint a start and end date to see it on the timeline.
      </p>
    );
  }
  return (
    <div className="p-4">
      <div className="mb-2 flex justify-between text-xs text-muted-foreground">
        <span>{layout.rangeStart ? formatDate(layout.rangeStart) : ''}</span>
        <span>{layout.rangeEnd ? formatDate(layout.rangeEnd) : ''}</span>
      </div>
      <div className="relative space-y-2">
        {layout.todayPct !== null ? (
          <div
            className="pointer-events-none absolute inset-y-0 z-10 w-px bg-red-500"
            style={{ left: `${layout.todayPct}%` }}
            title="Today"
          >
            <span className="absolute -top-5 -translate-x-1/2 rounded bg-red-500 px-1 text-[10px] text-white">
              Today
            </span>
          </div>
        ) : null}
        {layout.bars.map((bar) => {
          const sprint = byId.get(bar.id)!;
          const pct = sprint.totalTickets
            ? Math.round((sprint.doneTickets / sprint.totalTickets) * 100)
            : 0;
          return (
            <div key={bar.id} className="relative h-8 rounded bg-muted/60">
              <div
                className={cn(
                  'absolute inset-y-0 flex items-center overflow-hidden rounded',
                  STATUS_STYLE[sprint.status].bar,
                )}
                style={{ left: `${bar.leftPct}%`, width: `${bar.widthPct}%` }}
                title={`${sprint.name}: ${formatDate(sprint.startDate!)} – ${formatDate(sprint.endDate!)} · ${pct}% done`}
              >
                <div
                  className="absolute inset-y-0 left-0 bg-black/25"
                  style={{ width: `${pct}%` }}
                />
                <span className="relative truncate px-2 text-xs font-medium text-white">
                  {sprint.name} · {sprint.project.key}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
        {Object.values(STATUS_STYLE).map((style) => (
          <span key={style.label} className="flex items-center gap-1.5">
            <span className={cn('size-2.5 rounded-sm', style.bar)} /> {style.label}
          </span>
        ))}
        <span>Darker part of a bar = tickets done</span>
      </div>
    </div>
  );
}

function SprintCard({
  sprint,
  colors,
}: {
  sprint: SprintOverviewItem;
  colors: Map<string, string>;
}) {
  const shares = assigneeShares(
    sprint.assignees.map((assignee) => ({ name: assignee.user.name, total: assignee.total })),
    sprint.unassignedTickets,
    sprint.totalTickets,
  );
  const donePct = sprint.totalTickets
    ? Math.round((sprint.doneTickets / sprint.totalTickets) * 100)
    : 0;
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-medium">{sprint.name}</h3>
          <p className="text-xs text-muted-foreground">
            {sprint.project.name} ({sprint.project.key})
            {sprint.startDate && sprint.endDate
              ? ` · ${formatDate(sprint.startDate)} – ${formatDate(sprint.endDate)}`
              : ' · no dates yet'}
          </p>
        </div>
        <Badge>{STATUS_STYLE[sprint.status].label}</Badge>
      </div>

      <p className="mt-3 text-sm">
        <span className="text-2xl font-semibold tabular-nums">{sprint.totalTickets}</span> tickets ·{' '}
        {sprint.doneTickets} done ({donePct}%)
      </p>

      {sprint.totalTickets === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No tickets in this sprint yet.</p>
      ) : (
        <>
          <div
            className="mt-3 flex h-3 overflow-hidden rounded-full bg-muted"
            role="img"
            aria-label={`Tickets by person: ${shares.map((share) => `${share.name} ${share.count}`).join(', ')}`}
          >
            {sprint.assignees.map((assignee) => (
              <div
                key={assignee.user.id}
                style={{
                  width: `${(assignee.total / sprint.totalTickets) * 100}%`,
                  backgroundColor: colors.get(assignee.user.id),
                }}
                title={`${assignee.user.name}: ${assignee.total}`}
              />
            ))}
            {sprint.unassignedTickets > 0 ? (
              <div
                style={{
                  width: `${(sprint.unassignedTickets / sprint.totalTickets) * 100}%`,
                  backgroundColor: UNASSIGNED_COLOR,
                }}
                title={`Unassigned: ${sprint.unassignedTickets}`}
              />
            ) : null}
          </div>
          <ul className="mt-3 space-y-1.5">
            {sprint.assignees.map((assignee) => (
              <li key={assignee.user.id} className="flex items-center gap-2 text-sm">
                <span
                  className="size-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: colors.get(assignee.user.id) }}
                />
                <UserAvatar name={assignee.user.name} src={assignee.user.avatarUrl} size="sm" />
                <span className="min-w-0 flex-1 truncate">{assignee.user.name}</span>
                <span className="tabular-nums text-muted-foreground">
                  {assignee.total} ticket{assignee.total === 1 ? '' : 's'} · {assignee.done} done
                </span>
              </li>
            ))}
            {sprint.unassignedTickets > 0 ? (
              <li className="flex items-center gap-2 text-sm text-muted-foreground">
                <span
                  className="size-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: UNASSIGNED_COLOR }}
                />
                <span className="flex-1">Unassigned</span>
                <span className="tabular-nums">{sprint.unassignedTickets} tickets</span>
              </li>
            ) : null}
          </ul>
        </>
      )}
    </Card>
  );
}

export function SprintOverviewAdmin() {
  const overview = useSprintOverview();
  return (
    <QueryState query={overview}>
      {(data) =>
        data.sprints.length === 0 ? (
          <EmptyState
            title="No sprints yet"
            description="Create a sprint from a project's backlog and it will show up here."
          />
        ) : (
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Tile label="Sprints" value={data.totals.sprints} />
              <Tile label="Tickets in sprints" value={data.totals.tickets} />
              <Tile label="Done" value={data.totals.doneTickets} />
              <Tile label="Unassigned" value={data.totals.unassignedTickets} />
            </div>
            <Card>
              <div className="border-b p-3">
                <h2 className="text-sm font-medium">Timeline</h2>
              </div>
              <Timeline sprints={data.sprints} />
            </Card>
            <div className="grid gap-4 lg:grid-cols-2">
              {data.sprints.map((sprint) => (
                <SprintCard key={sprint.id} sprint={sprint} colors={personColors(data)} />
              ))}
            </div>
          </div>
        )
      }
    </QueryState>
  );
}
