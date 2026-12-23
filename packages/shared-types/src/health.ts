export type DependencyStatus = 'up' | 'down';

export interface DependencyHealth {
  status: DependencyStatus;
  latencyMs: number | null;
  /** Safe, non-sensitive failure description. Never includes connection strings. */
  error?: string;
}

export interface HealthReport {
  status: 'ok' | 'degraded';
  version: string;
  uptimeSeconds: number;
  timestamp: string;
  dependencies: {
    database: DependencyHealth;
    redis: DependencyHealth;
  };
  integrations: {
    githubConfigured: boolean;
    aiConfigured: boolean;
  };
}
