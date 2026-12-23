import type { LucideIcon } from 'lucide-react';
import { CircleAlert, FileQuestion, Inbox, Lock, RotateCw } from 'lucide-react';
import type * as React from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/*
 * Standard UI states required on every data screen (PRD 5.5):
 * loading, empty, error with retry, permission denied, not found.
 */

interface StateProps {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

function StatePanel({
  icon: Icon,
  tone = 'muted',
  title,
  description,
  action,
  className,
  role,
}: StateProps & { icon: LucideIcon; tone?: 'muted' | 'destructive'; role?: string }) {
  return (
    <div
      role={role}
      className={cn(
        'flex flex-col items-center justify-center gap-3 px-6 py-12 text-center',
        className,
      )}
    >
      <span
        className={cn(
          'flex size-10 items-center justify-center rounded-full',
          tone === 'destructive'
            ? 'bg-destructive/10 text-destructive'
            : 'bg-muted text-muted-foreground',
        )}
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="max-w-sm space-y-1">
        <p className="font-medium">{title}</p>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function EmptyState(props: StateProps & { icon?: LucideIcon }) {
  return <StatePanel icon={props.icon ?? Inbox} {...props} />;
}

export function ErrorState({
  onRetry,
  requestId,
  ...props
}: Partial<StateProps> & { onRetry?: () => void; requestId?: string }) {
  return (
    <StatePanel
      icon={CircleAlert}
      tone="destructive"
      role="alert"
      title={props.title ?? 'Something went wrong'}
      description={
        <>
          {props.description ?? 'We could not load this information.'}
          {requestId ? (
            <span className="mt-1 block font-mono text-xs">Reference: {requestId}</span>
          ) : null}
        </>
      }
      action={
        onRetry ? (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RotateCw /> Try again
          </Button>
        ) : (
          props.action
        )
      }
      className={props.className}
    />
  );
}

export function PermissionDeniedState(props: Partial<StateProps>) {
  return (
    <StatePanel
      icon={Lock}
      title={props.title ?? 'You do not have access'}
      description={
        props.description ?? 'Ask a project manager or administrator if you need access.'
      }
      action={props.action}
      className={props.className}
    />
  );
}

export function NotFoundState(props: Partial<StateProps>) {
  return (
    <StatePanel
      icon={FileQuestion}
      title={props.title ?? 'Not found'}
      description={props.description ?? 'It may have been moved, archived or deleted.'}
      action={props.action}
      className={props.className}
    />
  );
}

export function LoadingRows({ rows = 3, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}…</span>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-5 w-full" />
      ))}
    </div>
  );
}
