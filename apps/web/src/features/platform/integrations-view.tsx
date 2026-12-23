'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { GithubInstallationItem, IntegrationHealth } from '@hey/shared-types';
import { useState } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api-client';

export function IntegrationsView() {
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const health = useQuery({
    queryKey: ['github', 'health'],
    queryFn: async () => (await apiRequest<IntegrationHealth>('/integrations/github/health')).data,
  });
  const installs = useQuery({
    queryKey: ['github', 'installs'],
    queryFn: async () => (await apiRequest<GithubInstallationItem[]>('/integrations/github')).data,
  });
  const installUrl = useQuery({
    queryKey: ['github', 'install-url'],
    queryFn: async () =>
      (
        await apiRequest<{ url: string | null; configured: boolean }>(
          '/integrations/github/install-url',
        )
      ).data,
  });
  const [projectId, setProjectId] = useState('');
  const [repositoryId, setRepositoryId] = useState('');
  const mapRepo = useMutation({
    mutationFn: async () =>
      apiRequest('/integrations/github/repositories', {
        method: 'POST',
        body: { projectId, repositoryId },
      }),
    onSuccess: async () => client.invalidateQueries({ queryKey: ['github'] }),
  });
  const local = useMutation({
    mutationFn: async (form: FormData) =>
      apiRequest('/integrations/github/installations', {
        method: 'POST',
        body: {
          installationId: String(form.get('installationId') ?? ''),
          accountLogin: String(form.get('accountLogin') ?? ''),
          repositories: [
            {
              githubRepoId: String(form.get('githubRepoId') ?? '1'),
              fullName: String(form.get('fullName') ?? ''),
            },
          ],
        },
      }),
    onSuccess: async () => client.invalidateQueries({ queryKey: ['github'] }),
  });

  return (
    <div className="space-y-4">
      {error ? <Alert>{error}</Alert> : null}
      <QueryState query={health}>
        {(data) => (
          <Card>
            <CardHeader>
              <CardTitle>GitHub health</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              <p>
                {data.configured
                  ? 'GitHub App credentials are configured.'
                  : 'GitHub App is not configured. Local mapping still works.'}
              </p>
              <p>Installations: {data.installations}</p>
              <p>Last sync: {data.lastSyncAt ?? 'never'}</p>
              {data.lastError ? <p>{data.lastError}</p> : null}
              {installUrl.data?.url ? (
                <Button asChild className="mt-2">
                  <a href={installUrl.data.url}>Install GitHub App</a>
                </Button>
              ) : null}
            </CardContent>
          </Card>
        )}
      </QueryState>
      <Card>
        <CardHeader>
          <CardTitle>Register a local installation</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-2 md:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              void local
                .mutateAsync(new FormData(event.currentTarget))
                .catch((err) => setError(mutationErrorMessage(err)));
            }}
          >
            <Input name="installationId" placeholder="Installation ID" required />
            <Input name="accountLogin" placeholder="Account login" required />
            <Input name="fullName" placeholder="owner/repo" required />
            <Input name="githubRepoId" placeholder="GitHub repo ID" defaultValue="1" />
            <Button type="submit">Save installation</Button>
          </form>
        </CardContent>
      </Card>
      <QueryState query={installs}>
        {(items) => (
          <ul className="space-y-2 text-sm">
            {items.map((item) => (
              <li key={item.id} className="space-y-2 rounded-md border p-3">
                <p>
                  {item.accountLogin} · {item.repositories.map((repo) => repo.fullName).join(', ')}
                </p>
                {item.repositories.map((repo) => (
                  <p key={repo.id} className="text-xs text-muted-foreground">
                    {repo.fullName} mapped to {repo.projectIds.length} project(s)
                  </p>
                ))}
              </li>
            ))}
            <li className="rounded-md border p-3">
              <p className="mb-2 font-medium">Map a repository to a project</p>
              <div className="flex flex-wrap gap-2">
                <Input
                  value={projectId}
                  onChange={(event) => setProjectId(event.target.value)}
                  placeholder="Project ID"
                />
                <Input
                  value={repositoryId}
                  onChange={(event) => setRepositoryId(event.target.value)}
                  placeholder="Repository ID"
                />
                <Button
                  type="button"
                  onClick={() =>
                    void mapRepo.mutateAsync().catch((err) => setError(mutationErrorMessage(err)))
                  }
                >
                  Map
                </Button>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Repository IDs:{' '}
                {items
                  .flatMap((item) => item.repositories.map((repo) => `${repo.fullName}=${repo.id}`))
                  .join(', ') || 'none yet'}
              </p>
            </li>
          </ul>
        )}
      </QueryState>
    </div>
  );
}
