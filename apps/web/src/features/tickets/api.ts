'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BulkEditResult,
  LabelItem,
  SavedTicketFilterItem,
  TicketTemplateItem,
  PaginationMeta,
  TicketActivityItem,
  TicketAttachmentItem,
  TicketCommentItem,
  TicketDetail,
  TicketListItem,
  TicketStatusHistoryItem,
  WorkflowDetail,
} from '@hey/shared-types';
import { apiRequest } from '@/lib/api-client';
import { toQueryString } from '@/features/people/api';

export interface TicketFilters {
  q?: string;
  statusId?: string;
  type?: string;
  priority?: string;
  assigneeId?: string;
  reporterId?: string;
  labelId?: string;
  page: number;
  pageSize: number;
  sort?: string;
}

export const ticketKeys = {
  list: (project: string, filters: TicketFilters) => ['tickets', project, filters] as const,
  all: (project: string) => ['tickets', project] as const,
  detail: (idOrKey: string) => ['tickets', 'detail', idOrKey] as const,
  comments: (idOrKey: string) => ['tickets', 'comments', idOrKey] as const,
  activity: (idOrKey: string) => ['tickets', 'activity', idOrKey] as const,
  history: (idOrKey: string) => ['tickets', 'history', idOrKey] as const,
  attachments: (idOrKey: string) => ['tickets', 'attachments', idOrKey] as const,
  workflow: (project: string) => ['workflow', project] as const,
  labels: (project: string) => ['labels', project] as const,
};

export function useTickets(project: string, filters: TicketFilters) {
  return useQuery({
    queryKey: ticketKeys.list(project, filters),
    queryFn: async () => {
      const res = await apiRequest<TicketListItem[]>(
        `/projects/${project}/tickets${toQueryString({ ...filters })}`,
      );
      return { items: res.data, pagination: res.meta.pagination as PaginationMeta };
    },
    placeholderData: keepPreviousData,
  });
}

export function useTicket(idOrKey: string) {
  return useQuery({
    queryKey: ticketKeys.detail(idOrKey),
    queryFn: async () => (await apiRequest<TicketDetail>(`/tickets/${idOrKey}`)).data,
  });
}

export function useWorkflow(project: string) {
  return useQuery({
    queryKey: ticketKeys.workflow(project),
    queryFn: async () => (await apiRequest<WorkflowDetail>(`/projects/${project}/workflow`)).data,
  });
}

export function useLabels(project: string) {
  return useQuery({
    queryKey: ticketKeys.labels(project),
    queryFn: async () => (await apiRequest<LabelItem[]>(`/projects/${project}/labels`)).data,
  });
}

export function useTicketComments(idOrKey: string) {
  return useQuery({
    queryKey: ticketKeys.comments(idOrKey),
    queryFn: async () =>
      (await apiRequest<TicketCommentItem[]>(`/tickets/${idOrKey}/comments`)).data,
  });
}

export function useTicketActivity(idOrKey: string) {
  return useQuery({
    queryKey: ticketKeys.activity(idOrKey),
    queryFn: async () =>
      (await apiRequest<TicketActivityItem[]>(`/tickets/${idOrKey}/activity`)).data,
  });
}

export function useTicketHistory(idOrKey: string) {
  return useQuery({
    queryKey: ticketKeys.history(idOrKey),
    queryFn: async () =>
      (await apiRequest<TicketStatusHistoryItem[]>(`/tickets/${idOrKey}/history`)).data,
  });
}

export function useTicketAttachments(idOrKey: string) {
  return useQuery({
    queryKey: ticketKeys.attachments(idOrKey),
    queryFn: async () =>
      (await apiRequest<TicketAttachmentItem[]>(`/tickets/${idOrKey}/attachments`)).data,
  });
}

function useTicketWrite<TInput, TResult>(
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

export const useCreateTicket = (project: string) =>
  useTicketWrite(
    (input: Record<string, unknown>) =>
      send<TicketDetail>(`/projects/${project}/tickets`, 'POST', input),
    (_input, result) => [ticketKeys.all(project), ticketKeys.detail(result.key)],
  );

export const useUpdateTicket = (idOrKey: string) =>
  useTicketWrite(
    (input: Record<string, unknown>) => send<TicketDetail>(`/tickets/${idOrKey}`, 'PATCH', input),
    (_input, result) => [
      ticketKeys.all(result.project.key),
      ticketKeys.detail(result.key),
      ticketKeys.activity(result.key),
    ],
  );

export const useAssignTicket = (idOrKey: string) =>
  useTicketWrite(
    (assigneeId: string | null) =>
      send<TicketDetail>(`/tickets/${idOrKey}/assign`, 'POST', { assigneeId }),
    (_input, result) => [ticketKeys.detail(result.key), ticketKeys.activity(result.key)],
  );

export const useTransitionTicket = (idOrKey: string) =>
  useTicketWrite(
    (input: Record<string, unknown>) =>
      send<TicketDetail>(`/tickets/${idOrKey}/transition`, 'POST', input),
    (_input, result) => [
      ticketKeys.all(result.project.key),
      ticketKeys.detail(result.key),
      ticketKeys.activity(result.key),
      ticketKeys.history(result.key),
    ],
  );

export const useAddComment = (idOrKey: string) =>
  useTicketWrite(
    (input: { body: string; parentId?: string | null }) =>
      send<TicketCommentItem[]>(`/tickets/${idOrKey}/comments`, 'POST', input),
    () => [ticketKeys.comments(idOrKey), ticketKeys.activity(idOrKey)],
  );

export const useUploadAttachment = (idOrKey: string) =>
  useTicketWrite(
    async (file: File) => {
      const body = new FormData();
      body.append('file', file);
      return send<TicketAttachmentItem[]>(`/tickets/${idOrKey}/attachments`, 'POST', body);
    },
    () => [ticketKeys.attachments(idOrKey), ticketKeys.activity(idOrKey)],
  );

export const useAddWorkflowStatus = (project: string) =>
  useTicketWrite(
    (input: { key: string; name: string; category: string }) =>
      send<WorkflowDetail>(`/projects/${project}/workflow/statuses`, 'POST', input),
    () => [ticketKeys.workflow(project)],
  );

export const useUpdateWorkflowStatus = (project: string) =>
  useTicketWrite(
    (input: { statusId: string; wipLimit: number | null }) =>
      send<WorkflowDetail>(`/projects/${project}/workflow/statuses/${input.statusId}`, 'PATCH', {
        wipLimit: input.wipLimit,
      }),
    () => [ticketKeys.workflow(project)],
  );

export const useAddWorkflowTransition = (project: string) =>
  useTicketWrite(
    (input: { fromStatusId: string; toStatusId: string; name: string }) =>
      send<WorkflowDetail>(`/projects/${project}/workflow/transitions`, 'POST', input),
    () => [ticketKeys.workflow(project)],
  );

// ----- Saved filters and bulk edit (P1-39), templates (P1-41) -----

export const toolKeys = {
  filters: (project: string) => ['saved-filters', project] as const,
  templates: (project: string) => ['ticket-templates', project] as const,
};

export function useSavedFilters(project: string) {
  return useQuery({
    queryKey: toolKeys.filters(project),
    queryFn: async () =>
      (await apiRequest<SavedTicketFilterItem[]>(`/projects/${project}/saved-filters`)).data,
  });
}

export const useSaveFilter = (project: string) =>
  useTicketWrite(
    (input: { name: string; query: SavedTicketFilterItem['query']; isShared: boolean }) =>
      send<SavedTicketFilterItem>(`/projects/${project}/saved-filters`, 'POST', input),
    () => [toolKeys.filters(project)],
  );

export const useUpdateSavedFilter = (project: string) =>
  useTicketWrite(
    ({ id, ...input }: { id: string; isShared?: boolean; name?: string }) =>
      send<SavedTicketFilterItem>(`/saved-filters/${id}`, 'PATCH', input),
    () => [toolKeys.filters(project)],
  );

export const useDeleteSavedFilter = (project: string) =>
  useTicketWrite(
    (id: string) => send<undefined>(`/saved-filters/${id}`, 'DELETE'),
    () => [toolKeys.filters(project)],
  );

export const useBulkEditTickets = (project: string) =>
  useTicketWrite(
    (input: { ticketIds: string[]; changes: Record<string, unknown> }) =>
      send<BulkEditResult>(`/projects/${project}/tickets/bulk`, 'POST', input),
    () => [ticketKeys.all(project)],
  );

export function useTicketTemplates(project: string) {
  return useQuery({
    queryKey: toolKeys.templates(project),
    queryFn: async () =>
      (await apiRequest<TicketTemplateItem[]>(`/projects/${project}/ticket-templates`)).data,
  });
}

export const useSaveTicketTemplate = (project: string) =>
  useTicketWrite(
    ({ id, ...input }: { id?: string } & Record<string, unknown>) =>
      id
        ? send<TicketTemplateItem>(`/ticket-templates/${id}`, 'PATCH', input)
        : send<TicketTemplateItem>(`/projects/${project}/ticket-templates`, 'POST', input),
    () => [toolKeys.templates(project)],
  );

export const useDeleteTicketTemplate = (project: string) =>
  useTicketWrite(
    (id: string) => send<undefined>(`/ticket-templates/${id}`, 'DELETE'),
    () => [toolKeys.templates(project)],
  );
