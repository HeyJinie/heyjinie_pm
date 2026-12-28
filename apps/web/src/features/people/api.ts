'use client';

import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import type {
  CreatedAccount,
  DepartmentItem,
  OrganizationSettings,
  PaginationMeta,
  PermissionItem,
  PermissionKey,
  RoleItem,
  TeamDetail,
  TeamListItem,
  UserDetail,
  UserListItem,
} from '@hey/shared-types';
import { apiRequest } from '@/lib/api-client';

export interface UserFilters {
  q?: string;
  status?: string;
  departmentId?: string;
  teamId?: string;
  roleId?: string;
  page: number;
  pageSize: number;
  sort?: string;
}

export function toQueryString(
  params: Record<string, string | number | boolean | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export const peopleKeys = {
  users: (filters: UserFilters) => ['users', filters] as const,
  user: (id: string) => ['users', 'detail', id] as const,
  allUsers: ['users'] as const,
  departments: (includeInactive: boolean) => ['departments', includeInactive] as const,
  allDepartments: ['departments'] as const,
  teams: ['teams'] as const,
  team: (id: string) => ['teams', id] as const,
  roles: ['roles'] as const,
  permissions: ['permissions'] as const,
  organization: ['organization'] as const,
};

// ----- Queries -----

export function useUsers(filters: UserFilters) {
  return useQuery({
    queryKey: peopleKeys.users(filters),
    queryFn: async () => {
      const res = await apiRequest<UserListItem[]>(`/users${toQueryString({ ...filters })}`);
      return { items: res.data, pagination: res.meta.pagination as PaginationMeta };
    },
    placeholderData: keepPreviousData,
  });
}

/** Small picker list of active employees (first 100 by name). */
export function usePeoplePicker() {
  return useUsers({ status: 'ACTIVE', page: 1, pageSize: 100, sort: 'name:asc' });
}

export function useUser(id: string) {
  return useQuery({
    queryKey: peopleKeys.user(id),
    queryFn: async () => (await apiRequest<UserDetail>(`/users/${id}`)).data,
  });
}

export function useDepartments(includeInactive = false) {
  return useQuery({
    queryKey: peopleKeys.departments(includeInactive),
    queryFn: async () =>
      (await apiRequest<DepartmentItem[]>(`/departments${toQueryString({ includeInactive })}`))
        .data,
  });
}

export function useTeams() {
  return useQuery({
    queryKey: peopleKeys.teams,
    queryFn: async () => (await apiRequest<TeamListItem[]>('/teams')).data,
  });
}

export function useTeam(id: string) {
  return useQuery({
    queryKey: peopleKeys.team(id),
    queryFn: async () => (await apiRequest<TeamDetail>(`/teams/${id}`)).data,
  });
}

export function useRoles() {
  return useQuery({
    queryKey: peopleKeys.roles,
    queryFn: async () => (await apiRequest<RoleItem[]>('/roles')).data,
  });
}

export function usePermissionCatalogue() {
  return useQuery({
    queryKey: peopleKeys.permissions,
    queryFn: async () => (await apiRequest<PermissionItem[]>('/permissions')).data,
    staleTime: Infinity,
  });
}

export function useOrganization() {
  return useQuery({
    queryKey: peopleKeys.organization,
    queryFn: async () => (await apiRequest<OrganizationSettings>('/organization')).data,
  });
}

// ----- Mutations -----

/** Wraps a write call and refreshes the affected caches on success. */
function useWrite<TInput, TResult>(
  call: (input: TInput) => Promise<TResult>,
  invalidate: (input: TInput) => readonly (readonly unknown[])[],
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: async (_result, input) => {
      await Promise.all(
        invalidate(input).map((queryKey) => client.invalidateQueries({ queryKey })),
      );
    },
  });
}

const send = async <T>(path: string, method: string, body?: unknown) =>
  (await apiRequest<T>(path, { method, body })).data;

export const useInviteUser = () =>
  useWrite(
    (input: {
      email: string;
      name: string;
      designation?: string;
      departmentId?: string | null;
      roleIds?: string[];
    }) => send<UserDetail>('/users/invitations', 'POST', input),
    () => [peopleKeys.allUsers, peopleKeys.roles],
  );

export const useCreateAccount = () =>
  useWrite(
    (input: {
      email: string;
      name: string;
      designation?: string;
      departmentId?: string | null;
      roleIds?: string[];
    }) => send<CreatedAccount>('/users', 'POST', input),
    () => [peopleKeys.allUsers, peopleKeys.roles],
  );

export const useIssueTemporaryPassword = (id: string) =>
  useWrite(
    () => send<{ temporaryPassword: string }>(`/users/${id}/temporary-password`, 'POST'),
    () => [peopleKeys.user(id), peopleKeys.allUsers],
  );

export const useUpdateUser = (id: string) =>
  useWrite(
    (input: Record<string, unknown>) => send<UserDetail>(`/users/${id}`, 'PATCH', input),
    () => [peopleKeys.allUsers, peopleKeys.allDepartments, peopleKeys.teams],
  );

export const useSetUserStatus = (id: string) =>
  useWrite(
    (status: 'ACTIVE' | 'DEACTIVATED') =>
      send<UserDetail>(`/users/${id}/status`, 'PATCH', { status }),
    () => [peopleKeys.allUsers, peopleKeys.roles],
  );

/** Admin: turn off an employee's two-step sign-in (lost phone). */
export const useResetTwoFactor = (id: string) =>
  useWrite(
    () => send<{ twoFactorEnabled: false }>(`/users/${id}/2fa/reset`, 'POST'),
    () => [peopleKeys.user(id)],
  );

export const useRevokeUserSessions = (id: string) =>
  useWrite(
    () => send<{ revoked: number }>(`/users/${id}/sessions/revoke`, 'POST'),
    () => [],
  );

export const useAssignRole = (userId: string) =>
  useWrite(
    (roleId: string) => send<UserDetail>(`/users/${userId}/roles`, 'POST', { roleId }),
    () => [peopleKeys.allUsers, peopleKeys.roles],
  );

export const useRemoveRole = (userId: string) =>
  useWrite(
    (roleId: string) => send<UserDetail>(`/users/${userId}/roles/${roleId}`, 'DELETE'),
    () => [peopleKeys.allUsers, peopleKeys.roles],
  );

export const useSaveDepartment = () =>
  useWrite(
    ({
      id,
      ...input
    }: {
      id?: string;
      name?: string;
      description?: string | null;
      headUserId?: string | null;
      isActive?: boolean;
    }) =>
      id
        ? send<DepartmentItem>(`/departments/${id}`, 'PATCH', input)
        : send<DepartmentItem>('/departments', 'POST', input),
    () => [peopleKeys.allDepartments, peopleKeys.allUsers],
  );

export const useSaveTeam = () =>
  useWrite(
    ({
      id,
      ...input
    }: {
      id?: string;
      name?: string;
      description?: string | null;
      leadUserId?: string | null;
      capacityMinutesPerWeek?: number | null;
      isActive?: boolean;
    }) =>
      id
        ? send<TeamDetail>(`/teams/${id}`, 'PATCH', input)
        : send<TeamDetail>('/teams', 'POST', input),
    () => [peopleKeys.teams, peopleKeys.allUsers],
  );

export const useAddTeamMember = (teamId: string) =>
  useWrite(
    (input: { userId: string; teamRole?: string | null }) =>
      send<TeamDetail>(`/teams/${teamId}/members`, 'POST', input),
    () => [peopleKeys.teams, peopleKeys.allUsers],
  );

export const useRemoveTeamMember = (teamId: string) =>
  useWrite(
    (userId: string) => send<TeamDetail>(`/teams/${teamId}/members/${userId}`, 'DELETE'),
    () => [peopleKeys.teams, peopleKeys.allUsers],
  );

export const useCreateRole = () =>
  useWrite(
    (input: {
      key: string;
      name: string;
      description?: string | null;
      permissions: PermissionKey[];
    }) => send<RoleItem>('/roles', 'POST', input),
    () => [peopleKeys.roles],
  );

export const useSetRolePermissions = (roleId: string) =>
  useWrite(
    (permissions: PermissionKey[]) =>
      send<RoleItem>(`/roles/${roleId}/permissions`, 'PUT', { permissions }),
    () => [peopleKeys.roles],
  );

export const useUpdateOrganization = () =>
  useWrite(
    (input: Partial<Omit<OrganizationSettings, 'id' | 'slug' | 'logoUrl'>>) =>
      send<OrganizationSettings>('/organization', 'PATCH', input),
    () => [peopleKeys.organization],
  );
