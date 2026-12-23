'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  PaginationMeta,
  ProjectActivityItem,
  ProjectDetail,
  ProjectListItem,
} from '@hey/shared-types';
import { apiRequest } from '@/lib/api-client';
import { toQueryString } from '@/features/people/api';

export interface ProjectFilters {
  q?: string;
  status?: string;
  managerId?: string;
  includeArchived?: boolean;
  page: number;
  pageSize: number;
  sort?: string;
}

export const projectKeys = {
  list: (filters: ProjectFilters) => ['projects', filters] as const,
  all: ['projects'] as const,
  detail: (idOrKey: string) => ['projects', 'detail', idOrKey] as const,
  activity: (idOrKey: string) => ['projects', 'activity', idOrKey] as const,
};

export function useProjects(filters: ProjectFilters) {
  return useQuery({
    queryKey: projectKeys.list(filters),
    queryFn: async () => {
      const res = await apiRequest<ProjectListItem[]>(`/projects${toQueryString({ ...filters })}`);
      return { items: res.data, pagination: res.meta.pagination as PaginationMeta };
    },
    placeholderData: keepPreviousData,
  });
}

export function useProject(idOrKey: string) {
  return useQuery({
    queryKey: projectKeys.detail(idOrKey),
    queryFn: async () => (await apiRequest<ProjectDetail>(`/projects/${idOrKey}`)).data,
  });
}

export function useProjectActivity(idOrKey: string) {
  return useQuery({
    queryKey: projectKeys.activity(idOrKey),
    queryFn: async () =>
      (await apiRequest<ProjectActivityItem[]>(`/projects/${idOrKey}/activity`)).data,
  });
}

function useWrite<TInput, TResult>(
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

const refreshProject = (result: ProjectDetail) => [
  projectKeys.all,
  projectKeys.detail(result.id),
  projectKeys.detail(result.key),
  projectKeys.activity(result.id),
  projectKeys.activity(result.key),
];

export const useCreateProject = () =>
  useWrite(
    (input: Record<string, unknown>) => send<ProjectDetail>('/projects', 'POST', input),
    (_input, result) => refreshProject(result),
  );

export const useUpdateProject = (idOrKey: string) =>
  useWrite(
    (input: Record<string, unknown>) => send<ProjectDetail>(`/projects/${idOrKey}`, 'PATCH', input),
    (_input, result) => refreshProject(result),
  );

export const useArchiveProject = (idOrKey: string) =>
  useWrite(
    () => send<ProjectDetail>(`/projects/${idOrKey}/archive`, 'POST'),
    (_input, result) => refreshProject(result),
  );

export const useRestoreProject = (idOrKey: string) =>
  useWrite(
    () => send<ProjectDetail>(`/projects/${idOrKey}/restore`, 'POST'),
    (_input, result) => refreshProject(result),
  );

export const useAddProjectMember = (idOrKey: string) =>
  useWrite(
    (input: { userId: string; roleId: string }) =>
      send<ProjectDetail>(`/projects/${idOrKey}/members`, 'POST', input),
    (_input, result) => refreshProject(result),
  );

export const useUpdateProjectMember = (idOrKey: string) =>
  useWrite(
    (input: { userId: string; roleId: string }) =>
      send<ProjectDetail>(`/projects/${idOrKey}/members/${input.userId}`, 'PATCH', {
        roleId: input.roleId,
      }),
    (_input, result) => refreshProject(result),
  );

export const useRemoveProjectMember = (idOrKey: string) =>
  useWrite(
    (userId: string) => send<ProjectDetail>(`/projects/${idOrKey}/members/${userId}`, 'DELETE'),
    (_input, result) => refreshProject(result),
  );

export const useAddProjectTeam = (idOrKey: string) =>
  useWrite(
    (teamId: string) => send<ProjectDetail>(`/projects/${idOrKey}/teams`, 'POST', { teamId }),
    (_input, result) => refreshProject(result),
  );

export const useRemoveProjectTeam = (idOrKey: string) =>
  useWrite(
    (teamId: string) => send<ProjectDetail>(`/projects/${idOrKey}/teams/${teamId}`, 'DELETE'),
    (_input, result) => refreshProject(result),
  );

export const useCreateComponent = (idOrKey: string) =>
  useWrite(
    (input: { name: string; description?: string | null; leadUserId?: string | null }) =>
      send<ProjectDetail>(`/projects/${idOrKey}/components`, 'POST', input),
    (_input, result) => refreshProject(result),
  );

export const useCreateMilestone = (idOrKey: string) =>
  useWrite(
    (input: { name: string; description?: string | null; dueDate?: string | null }) =>
      send<ProjectDetail>(`/projects/${idOrKey}/milestones`, 'POST', input),
    (_input, result) => refreshProject(result),
  );
