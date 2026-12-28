'use client';

import type { UserDetail } from '@hey/shared-types';
import { AVATAR_MAX_BYTES } from '@hey/shared-validation';
import { Bell, ImageUp, LogOut, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { WEEKDAYS } from '@/features/people/format';
import { UserAvatar } from '@/features/people/user-avatar';
import { ApiError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/datetime';
import { cn } from '@/lib/utils';
import {
  describeDevice,
  useMyProfile,
  useMySessions,
  useRemoveAvatar,
  useRevokeSession,
  useUpdateMyProfile,
  useUploadAvatar,
} from './api';
import { TwoFactorCard } from './two-factor-card';

export function ProfileView() {
  const profile = useMyProfile();
  return (
    <QueryState query={profile}>
      {(me) => (
        <div className="grid gap-4 xl:grid-cols-3">
          <div className="space-y-4 xl:col-span-2">
            <PhotoCard me={me} />
            <DetailsForm key={me.id + me.workingDays.join() + me.timezone} me={me} />
          </div>
          <div className="space-y-4">
            <OrganizationCard me={me} />
            <TwoFactorCard />
            <DevicesCard />
          </div>
        </div>
      )}
    </QueryState>
  );
}

function PhotoCard({ me }: { me: UserDetail }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadAvatar();
  const remove = useRemoveAvatar();
  const [localError, setLocalError] = useState<string | null>(null);
  const error = localError ?? mutationErrorMessage(upload.error ?? remove.error);
  // The app shell reads the user on the server; refresh it after a change.
  const done = () => router.refresh();

  function onFile(file: File | undefined) {
    setLocalError(null);
    if (!file) return;
    if (file.size > AVATAR_MAX_BYTES) {
      setLocalError('Images must be 2 MB or smaller.');
      return;
    }
    upload.mutate(file, { onSuccess: done });
  }

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-5 pt-5">
        <UserAvatar name={me.name} src={me.avatarUrl} size="lg" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-lg font-semibold">{me.name}</p>
          <p className="text-sm text-muted-foreground">{me.email}</p>
          <p className="text-xs text-muted-foreground">PNG, JPEG or WebP, up to 2 MB.</p>
        </div>
        <div className="flex gap-2">
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            aria-label="Choose a profile photo"
            onChange={(e) => {
              onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <Button
            variant="outline"
            disabled={upload.isPending}
            onClick={() => input.current?.click()}
          >
            <ImageUp />{' '}
            {upload.isPending ? 'Uploading…' : me.avatarUrl ? 'Change photo' : 'Upload photo'}
          </Button>
          {me.avatarUrl ? (
            <Button
              variant="ghost"
              disabled={remove.isPending}
              onClick={() => remove.mutate(undefined, { onSuccess: done })}
              aria-label="Remove photo"
            >
              <Trash2 />
            </Button>
          ) : null}
        </div>
        {error ? <Alert className="w-full">{error}</Alert> : null}
      </CardContent>
    </Card>
  );
}

function DetailsForm({ me }: { me: UserDetail }) {
  const router = useRouter();
  const update = useUpdateMyProfile();
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState({
    name: me.name,
    timezone: me.timezone,
    workingDays: me.workingDays,
    workDayStart: me.workDayStart ?? '',
    workDayEnd: me.workDayEnd ?? '',
    skills: me.skills.join(', '),
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setSaved(false);
    setForm((f) => ({ ...f, [key]: value }));
  };
  const fieldError = (path: string) =>
    update.error instanceof ApiError
      ? update.error.details.find((d) => d.path === path)?.message
      : undefined;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await update.mutateAsync({
      name: form.name,
      timezone: form.timezone,
      workingDays: form.workingDays,
      workDayStart: form.workDayStart || null,
      workDayEnd: form.workDayEnd || null,
      skills: form.skills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setSaved(true);
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your details</CardTitle>
        <CardDescription>
          Working days and hours are used for sprint capacity. Leave them empty to use the
          organization defaults.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void onSubmit(e).catch(() => undefined)} className="space-y-4">
          {update.error ? <Alert>{mutationErrorMessage(update.error)}</Alert> : null}
          {saved ? <Alert variant="success">Your details were saved.</Alert> : null}
          <fieldset disabled={update.isPending} className="grid gap-4 sm:grid-cols-2">
            <FormField id="me-name" label="Name" error={fieldError('name')}>
              {(f) => (
                <Input
                  {...f}
                  value={form.name}
                  onChange={(e) => set('name', e.target.value)}
                  required
                />
              )}
            </FormField>
            <FormField
              id="me-timezone"
              label="Timezone"
              hint="IANA name, e.g. Asia/Karachi"
              error={fieldError('timezone')}
            >
              {(f) => (
                <Input
                  {...f}
                  value={form.timezone}
                  onChange={(e) => set('timezone', e.target.value)}
                />
              )}
            </FormField>
            <div className="space-y-1.5 sm:col-span-2">
              <p className="text-sm font-medium" id="me-days-label">
                Working days
              </p>
              <div role="group" aria-labelledby="me-days-label" className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((day) => {
                  const on = form.workingDays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        set(
                          'workingDays',
                          on
                            ? form.workingDays.filter((d) => d !== day.value)
                            : [...form.workingDays, day.value],
                        )
                      }
                      className={cn(
                        'h-8 rounded-md border px-3 text-sm',
                        on
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'bg-card hover:bg-accent',
                      )}
                    >
                      {day.short}
                    </button>
                  );
                })}
              </div>
            </div>
            <FormField id="me-start" label="Day starts" error={fieldError('workDayStart')}>
              {(f) => (
                <Input
                  {...f}
                  type="time"
                  value={form.workDayStart}
                  onChange={(e) => set('workDayStart', e.target.value)}
                />
              )}
            </FormField>
            <FormField id="me-end" label="Day ends" error={fieldError('workDayEnd')}>
              {(f) => (
                <Input
                  {...f}
                  type="time"
                  value={form.workDayEnd}
                  onChange={(e) => set('workDayEnd', e.target.value)}
                />
              )}
            </FormField>
            <div className="sm:col-span-2">
              <FormField
                id="me-skills"
                label="Skills"
                hint="Comma separated, e.g. React, QA automation"
              >
                {(f) => (
                  <Input
                    {...f}
                    value={form.skills}
                    onChange={(e) => set('skills', e.target.value)}
                  />
                )}
              </FormField>
            </div>
          </fieldset>
          <div className="flex justify-end">
            <Button type="submit" disabled={update.isPending}>
              {update.isPending ? 'Saving…' : 'Save details'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** Read-only: these fields are managed by administrators. */
function OrganizationCard({ me }: { me: UserDetail }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>At work</CardTitle>
        <CardDescription>Ask an administrator to change these.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p>
          <span className="text-muted-foreground">Designation:</span> {me.designation ?? '—'}
        </p>
        <p>
          <span className="text-muted-foreground">Department:</span> {me.department?.name ?? '—'}
        </p>
        <p>
          <span className="text-muted-foreground">Manager:</span> {me.manager?.name ?? '—'}
        </p>
        <p>
          <span className="text-muted-foreground">Teams:</span>{' '}
          {me.teams.length ? me.teams.map((t) => t.name).join(', ') : '—'}
        </p>
        <div className="flex flex-wrap gap-1 pt-1">
          {me.roles.map((r) => (
            <Badge key={r.id} variant="secondary">
              {r.name}
            </Badge>
          ))}
        </div>
        <Button variant="outline" size="sm" className="mt-2" asChild>
          <Link href="/notifications">
            <Bell /> Notification settings
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function DevicesCard() {
  const sessions = useMySessions();
  const revoke = useRevokeSession();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Signed-in devices</CardTitle>
        <CardDescription>Sign out anywhere you no longer use.</CardDescription>
      </CardHeader>
      <CardContent>
        {revoke.error ? <Alert className="mb-3">{mutationErrorMessage(revoke.error)}</Alert> : null}
        <QueryState query={sessions} loadingRows={2}>
          {(list) => (
            <ul className="divide-y">
              {list.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {describeDevice(s.userAgent)}{' '}
                      {s.current ? <Badge variant="success">This device</Badge> : null}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Last active {formatDateTime(s.lastSeenAt)}
                      {s.ipAddress ? ` · ${s.ipAddress}` : ''}
                    </p>
                  </div>
                  {!s.current ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Sign out ${describeDevice(s.userAgent)}`}
                      disabled={revoke.isPending}
                      onClick={() => revoke.mutate(s.id)}
                    >
                      <LogOut />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </QueryState>
      </CardContent>
    </Card>
  );
}
