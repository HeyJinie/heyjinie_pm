'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SessionSummary, UserDetail } from '@hey/shared-types';
import { apiRequest } from '@/lib/api-client';

export const profileKeys = {
  me: ['profile', 'me'] as const,
  sessions: ['profile', 'sessions'] as const,
};

export function useMyProfile() {
  return useQuery({
    queryKey: profileKeys.me,
    queryFn: async () => (await apiRequest<UserDetail>('/users/me')).data,
  });
}

export function useMySessions() {
  return useQuery({
    queryKey: profileKeys.sessions,
    queryFn: async () => (await apiRequest<SessionSummary[]>('/auth/sessions')).data,
  });
}

function useProfileWrite<TInput, TResult>(call: (input: TInput) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: profileKeys.me }),
        client.invalidateQueries({ queryKey: ['users'] }),
      ]);
    },
  });
}

export const useUpdateMyProfile = () =>
  useProfileWrite(
    async (input: Record<string, unknown>) =>
      (await apiRequest<UserDetail>('/users/me', { method: 'PATCH', body: input })).data,
  );

export const useUploadAvatar = () =>
  useProfileWrite(async (file: File) => {
    const body = new FormData();
    body.append('file', file);
    return (await apiRequest<UserDetail>('/users/me/avatar', { method: 'POST', body })).data;
  });

export const useRemoveAvatar = () =>
  useProfileWrite(
    async () => (await apiRequest<UserDetail>('/users/me/avatar', { method: 'DELETE' })).data,
  );

export function useRevokeSession() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (sessionId: string) =>
      apiRequest(`/auth/sessions/${sessionId}`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: profileKeys.sessions }),
  });
}

/** "Chrome on Windows" style label from a user-agent string. */
export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /Chrome\//.test(userAgent)
      ? 'Chrome'
      : /Firefox\//.test(userAgent)
        ? 'Firefox'
        : /Safari\//.test(userAgent)
          ? 'Safari'
          : 'Browser';
  const os = /Windows/.test(userAgent)
    ? 'Windows'
    : /Android/.test(userAgent)
      ? 'Android'
      : /iPhone|iPad/.test(userAgent)
        ? 'iOS'
        : /Mac OS X/.test(userAgent)
          ? 'macOS'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : 'unknown OS';
  return `${browser} on ${os}`;
}
