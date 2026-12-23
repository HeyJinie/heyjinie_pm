'use client';

import type { DependencyHealth } from '@hey/shared-types';
import { CircleCheck, CircleX, Server } from 'lucide-react';
import { ErrorState, LoadingRows } from '@/components/states/states';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiError } from '@/lib/api-client';
import { formatTime } from '@/lib/datetime';
import { useHealth } from './use-health';

function DependencyRow({ name, health }: { name: string; health: DependencyHealth }) {
  const up = health.status === 'up';
  return (
    <li className="flex items-center justify-between gap-4 py-2">
      <span className="flex items-center gap-2 text-sm">
        {up ? (
          <CircleCheck className="size-4 text-success" aria-hidden />
        ) : (
          <CircleX className="size-4 text-destructive" aria-hidden />
        )}
        {name}
      </span>
      <span className="text-sm text-muted-foreground tabular-nums">
        {up ? `${health.latencyMs ?? 0} ms` : (health.error ?? 'down')}
      </span>
    </li>
  );
}

/** Live readiness of the API and its dependencies, read from GET /api/v1/health. */
export function SystemStatusCard() {
  const { data, error, isPending, refetch, isFetching } = useHealth();

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-4">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            <Server className="size-4 text-muted-foreground" aria-hidden /> System status
          </CardTitle>
          <CardDescription>API, database and cache readiness.</CardDescription>
        </div>
        {data ? (
          <Badge variant={data.status === 'ok' ? 'success' : 'warning'}>
            {data.status === 'ok' ? 'Operational' : 'Degraded'}
          </Badge>
        ) : null}
      </CardHeader>
      <CardContent>
        {isPending ? (
          <LoadingRows rows={3} label="Checking system status" />
        ) : error ? (
          <ErrorState
            title="API unreachable"
            description="The web app could not reach the API. Check that it is running on port 4000."
            requestId={error instanceof ApiError ? error.requestId : undefined}
            onRetry={() => void refetch()}
            className="py-6"
          />
        ) : (
          <>
            <ul className="divide-y" aria-busy={isFetching}>
              <DependencyRow name="PostgreSQL" health={data.dependencies.database} />
              <DependencyRow name="Redis" health={data.dependencies.redis} />
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">
              GitHub {data.integrations.githubConfigured ? 'configured' : 'not configured'} · AI{' '}
              {data.integrations.aiConfigured ? 'configured' : 'not configured'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Version {data.version} · up {Math.floor(data.uptimeSeconds / 60)} min · checked{' '}
              {formatTime(data.timestamp)}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
