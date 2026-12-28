'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BacklogProjectSummary,
  BacklogTicketItem,
  BoardDetail,
  SprintDetail,
  SprintListItem,
  TicketDetail,
} from '@hey/shared-types';
import { apiRequest } from '@/lib/api-client';
import { toQueryString } from '@/features/people/api';

export interface BacklogFilters {
  q?: string;
  type?: string;
  priority?: string;
  assigneeId?: string;
  epicId?: string;
  includeDone?: boolean;
}

export interface BoardFilters {
  q?: string;
  type?: string;
  priority?: string;
  assigneeId?: string;
  labelId?: string;
  swimlane?: string;
}

export const scrumKeys = {
  overview: ['backlog'] as const,
  board: (project: string, filters: BoardFilters) => ['board', project, filters] as const,
  backlog: (project: string, filters: BacklogFilters) => ['backlog', project, filters] as const,
  sprints: (project?: string, status?: string) =>
    ['sprints', project ?? 'all', status ?? ''] as const,
  openSprints: (project: string) => ['sprints', project, 'open-details'] as const,
  sprint: (id: string) => ['sprints', 'detail', id] as const,
};

export function useBoard(project: string, filters: BoardFilters) {
  return useQuery({
    queryKey: scrumKeys.board(project, filters),
    queryFn: async () =>
      (await apiRequest<BoardDetail>(`/projects/${project}/board${toQueryString({ ...filters })}`))
        .data,
    enabled: Boolean(project),
  });
}

export function useMoveBoardTicket(project: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      ticketKey: string;
      toStatusId: string;
      blockerReason?: string;
      acceptanceCriteria?: string;
      codeReviewUrl?: string;
    }) =>
      (
        await apiRequest<TicketDetail>(`/tickets/${input.ticketKey}/transition`, {
          method: 'POST',
          body: {
            toStatusId: input.toStatusId,
            blockerReason: input.blockerReason,
            acceptanceCriteria: input.acceptanceCriteria,
            codeReviewUrl: input.codeReviewUrl,
          },
        })
      ).data,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['board', project] }),
        client.invalidateQueries({ queryKey: ['tickets', project] }),
        client.invalidateQueries({ queryKey: ['backlog', project] }),
        client.invalidateQueries({ queryKey: scrumKeys.openSprints(project) }),
      ]);
    },
  });
}

export function useBacklogOverview() {
  return useQuery({
    queryKey: scrumKeys.overview,
    queryFn: async () => (await apiRequest<BacklogProjectSummary[]>('/backlog')).data,
  });
}

export function useBacklog(project: string, filters: BacklogFilters) {
  return useQuery({
    queryKey: scrumKeys.backlog(project, filters),
    queryFn: async () =>
      (
        await apiRequest<BacklogTicketItem[]>(
          `/projects/${project}/backlog${toQueryString({
            ...filters,
            includeDone: filters.includeDone ? 'true' : undefined,
          })}`,
        )
      ).data,
    enabled: Boolean(project),
  });
}

export function useProjectSprints(project: string, status?: string) {
  return useQuery({
    queryKey: scrumKeys.sprints(project, status),
    queryFn: async () =>
      (
        await apiRequest<SprintListItem[]>(
          `/projects/${project}/sprints${toQueryString({ status })}`,
        )
      ).data,
    enabled: Boolean(project),
  });
}

export function useOpenSprintDetails(project: string) {
  return useQuery({
    queryKey: scrumKeys.openSprints(project),
    queryFn: async () => {
      const list = (await apiRequest<SprintListItem[]>(`/projects/${project}/sprints`)).data.filter(
        (sprint) => sprint.status !== 'COMPLETED',
      );
      return Promise.all(
        list.map(async (sprint) => (await apiRequest<SprintDetail>(`/sprints/${sprint.id}`)).data),
      );
    },
    enabled: Boolean(project),
  });
}

export function useVisibleSprints(status?: string) {
  return useQuery({
    queryKey: scrumKeys.sprints(undefined, status),
    queryFn: async () =>
      (await apiRequest<SprintListItem[]>(`/sprints${toQueryString({ status })}`)).data,
  });
}

export function useSprint(id: string) {
  return useQuery({
    queryKey: scrumKeys.sprint(id),
    queryFn: async () => (await apiRequest<SprintDetail>(`/sprints/${id}`)).data,
    enabled: Boolean(id),
  });
}

function useScrumWrite<TInput, TResult>(
  call: (input: TInput) => Promise<TResult>,
  invalidate: (input: TInput, result: TResult) => readonly (readonly unknown[])[],
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: async (result, input) => {
      await Promise.all(
        invalidate(input, result).map((queryKey) => client.invalidateQueries({ queryKey })),
      );
    },
  });
}

const send = async <T>(path: string, method: string, body?: unknown) =>
  (await apiRequest<T>(path, { method, body })).data;

export const useReorderBacklog = (project: string) =>
  useScrumWrite(
    (ticketIds: string[]) =>
      send<BacklogTicketItem[]>(`/projects/${project}/backlog/reorder`, 'POST', { ticketIds }),
    () => [['backlog', project], scrumKeys.overview],
  );

export const useMoveBacklogTickets = (project: string) =>
  useScrumWrite(
    (input: { ticketIds: string[]; sprintId: string }) =>
      send<SprintDetail>(`/projects/${project}/backlog/move`, 'POST', input),
    (input) => [
      ['backlog', project],
      scrumKeys.sprints(project),
      scrumKeys.openSprints(project),
      scrumKeys.sprint(input.sprintId),
    ],
  );

export const useCreateSprint = (project: string) =>
  useScrumWrite(
    (input: Record<string, unknown>) =>
      send<SprintDetail>(`/projects/${project}/sprints`, 'POST', input),
    () => [
      scrumKeys.sprints(project),
      scrumKeys.openSprints(project),
      scrumKeys.sprints(),
      scrumKeys.overview,
    ],
  );

export const useUpdateSprint = (id: string) =>
  useScrumWrite(
    (input: Record<string, unknown>) => send<SprintDetail>(`/sprints/${id}`, 'PATCH', input),
    (_input, result) => [
      scrumKeys.sprint(id),
      scrumKeys.sprints(result.project.key),
      scrumKeys.openSprints(result.project.key),
    ],
  );

export const useStartSprint = (id: string) =>
  useScrumWrite(
    () => send<SprintDetail>(`/sprints/${id}/start`, 'POST'),
    (_input, result) => [
      scrumKeys.sprint(id),
      scrumKeys.sprints(result.project.key),
      scrumKeys.openSprints(result.project.key),
      scrumKeys.overview,
    ],
  );

export const useCompleteSprint = (id: string) =>
  useScrumWrite(
    (input: { incompleteAction: 'backlog' | 'next_sprint'; nextSprintId?: string }) =>
      send<SprintDetail>(`/sprints/${id}/complete`, 'POST', input),
    (_input, result) => [
      scrumKeys.sprint(id),
      scrumKeys.sprints(result.project.key),
      scrumKeys.openSprints(result.project.key),
      ['backlog', result.project.key],
      scrumKeys.overview,
    ],
  );

export const useAddSprintTickets = (id: string) =>
  useScrumWrite(
    (ticketIds: string[]) => send<SprintDetail>(`/sprints/${id}/tickets`, 'POST', { ticketIds }),
    (_input, result) => [
      scrumKeys.sprint(id),
      scrumKeys.openSprints(result.project.key),
      ['backlog', result.project.key],
    ],
  );

export const useRemoveSprintTicket = (id: string) =>
  useScrumWrite(
    (ticketId: string) => send<SprintDetail>(`/sprints/${id}/tickets/${ticketId}`, 'DELETE'),
    (_input, result) => [
      scrumKeys.sprint(id),
      scrumKeys.openSprints(result.project.key),
      ['backlog', result.project.key],
    ],
  );

export const useReorderSprint = (id: string) =>
  useScrumWrite(
    (ticketIds: string[]) => send<SprintDetail>(`/sprints/${id}/reorder`, 'POST', { ticketIds }),
    (_input, result) => [scrumKeys.sprint(id), scrumKeys.openSprints(result.project.key)],
  );
