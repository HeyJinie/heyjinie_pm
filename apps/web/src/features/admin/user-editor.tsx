'use client';

import type { RoleItem, UserDetail } from '@hey/shared-types';
import { ArrowLeft, KeyRound, LogOut, ShieldOff, Plus, UserCheck, UserX, X } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import {
  useAssignRole,
  useDepartments,
  useIssueTemporaryPassword,
  usePeoplePicker,
  useRemoveRole,
  useResetTwoFactor,
  useRevokeUserSessions,
  useRoles,
  useSetUserStatus,
  useUpdateUser,
  useUser,
} from '@/features/people/api';
import { formatDateTime, STATUS_LABEL, STATUS_VARIANT, WEEKDAYS } from '@/features/people/format';
import { UserAvatar } from '@/features/people/user-avatar';
import { ApiError } from '@/lib/api-client';
import { useCan, useCurrentUser } from '@/lib/current-user';
import { cn } from '@/lib/utils';
import { CopyField } from './create-account-dialog';

export function UserEditor({ userId }: { userId: string }) {
  const user = useUser(userId);
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" asChild>
        <Link href="/admin/users">
          <ArrowLeft /> All employees
        </Link>
      </Button>
      <QueryState query={user}>
        {(data) => (
          <div className="grid gap-4 xl:grid-cols-3">
            <div className="space-y-4 xl:col-span-2">
              <Header user={data} />
              <ProfileForm key={data.id + data.createdAt} user={data} />
            </div>
            <div className="space-y-4">
              <RolesCard user={data} />
              <AccessCard user={data} />
            </div>
          </div>
        )}
      </QueryState>
    </div>
  );
}

function Header({ user }: { user: UserDetail }) {
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-4 pt-5">
        <UserAvatar name={user.name} src={user.avatarUrl} />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold">{user.name}</p>
          <p className="text-sm text-muted-foreground">{user.email}</p>
        </div>
        <Badge variant={STATUS_VARIANT[user.status]}>{STATUS_LABEL[user.status]}</Badge>
      </CardContent>
    </Card>
  );
}

function ProfileForm({ user }: { user: UserDetail }) {
  const canEdit = useCan('users.update');
  const update = useUpdateUser(user.id);
  const departments = useDepartments();
  const people = usePeoplePicker();
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState({
    name: user.name,
    designation: user.designation ?? '',
    departmentId: user.department?.id ?? '',
    managerId: user.manager?.id ?? '',
    timezone: user.timezone,
    employmentType: user.employmentType ?? '',
    joinedOn: user.joinedOn ?? '',
    workingDays: user.workingDays,
    workDayStart: user.workDayStart ?? '',
    workDayEnd: user.workDayEnd ?? '',
    skills: user.skills.join(', '),
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setSaved(false);
    setForm((f) => ({ ...f, [key]: value }));
  };

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await update.mutateAsync({
      name: form.name,
      designation: form.designation,
      departmentId: form.departmentId || null,
      managerId: form.managerId || null,
      timezone: form.timezone,
      employmentType: form.employmentType || null,
      joinedOn: form.joinedOn || null,
      workingDays: form.workingDays,
      workDayStart: form.workDayStart || null,
      workDayEnd: form.workDayEnd || null,
      skills: form.skills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setSaved(true);
  }

  const fieldError = (path: string) =>
    update.error instanceof ApiError
      ? update.error.details.find((d) => d.path === path)?.message
      : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>
          Working days and hours fall back to the organization defaults when empty.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void onSubmit(e).catch(() => undefined)} className="space-y-4">
          {update.error ? <Alert>{mutationErrorMessage(update.error)}</Alert> : null}
          {saved ? <Alert variant="success">Profile saved.</Alert> : null}
          <fieldset disabled={!canEdit || update.isPending} className="grid gap-4 sm:grid-cols-2">
            <FormField id="name" label="Full name" error={fieldError('name')}>
              {(f) => (
                <Input {...f} value={form.name} onChange={(e) => set('name', e.target.value)} />
              )}
            </FormField>
            <FormField id="designation" label="Designation">
              {(f) => (
                <Input
                  {...f}
                  value={form.designation}
                  onChange={(e) => set('designation', e.target.value)}
                />
              )}
            </FormField>
            <FormField id="department" label="Department" error={fieldError('departmentId')}>
              {(f) => (
                <Select
                  {...f}
                  value={form.departmentId}
                  onChange={(e) => set('departmentId', e.target.value)}
                >
                  <option value="">None</option>
                  {user.department &&
                  !departments.data?.some((d) => d.id === user.department!.id) ? (
                    <option value={user.department.id}>{user.department.name} (inactive)</option>
                  ) : null}
                  {departments.data?.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>
            <FormField id="manager" label="Manager" error={fieldError('managerId')}>
              {(f) => (
                <Select
                  {...f}
                  value={form.managerId}
                  onChange={(e) => set('managerId', e.target.value)}
                >
                  <option value="">None</option>
                  {people.data?.items
                    .filter((p) => p.id !== user.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </Select>
              )}
            </FormField>
            <FormField
              id="timezone"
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
            <FormField id="employmentType" label="Employment type">
              {(f) => (
                <Select
                  {...f}
                  value={form.employmentType}
                  onChange={(e) => set('employmentType', e.target.value)}
                >
                  <option value="">Not set</option>
                  <option value="FULL_TIME">Full-time</option>
                  <option value="PART_TIME">Part-time</option>
                  <option value="CONTRACTOR">Contractor</option>
                  <option value="INTERN">Intern</option>
                </Select>
              )}
            </FormField>
            <FormField id="joinedOn" label="Joined on">
              {(f) => (
                <Input
                  {...f}
                  type="date"
                  value={form.joinedOn}
                  onChange={(e) => set('joinedOn', e.target.value)}
                />
              )}
            </FormField>
            <FormField id="skills" label="Skills" hint="Comma separated">
              {(f) => (
                <Input {...f} value={form.skills} onChange={(e) => set('skills', e.target.value)} />
              )}
            </FormField>
            <div className="space-y-1.5 sm:col-span-2">
              <p className="text-sm font-medium" id="days-label">
                Working days
              </p>
              <div role="group" aria-labelledby="days-label" className="flex flex-wrap gap-1.5">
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
            <FormField id="workDayStart" label="Day starts" error={fieldError('workDayStart')}>
              {(f) => (
                <Input
                  {...f}
                  type="time"
                  value={form.workDayStart}
                  onChange={(e) => set('workDayStart', e.target.value)}
                />
              )}
            </FormField>
            <FormField id="workDayEnd" label="Day ends" error={fieldError('workDayEnd')}>
              {(f) => (
                <Input
                  {...f}
                  type="time"
                  value={form.workDayEnd}
                  onChange={(e) => set('workDayEnd', e.target.value)}
                />
              )}
            </FormField>
          </fieldset>
          {canEdit ? (
            <div className="flex justify-end">
              <Button type="submit" disabled={update.isPending}>
                {update.isPending ? 'Saving…' : 'Save profile'}
              </Button>
            </div>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}

function RolesCard({ user }: { user: UserDetail }) {
  const canManage = useCan('roles.manage');
  const roles = useRoles();
  const assign = useAssignRole(user.id);
  const remove = useRemoveRole(user.id);
  const [roleId, setRoleId] = useState('');
  const available = (roles.data ?? []).filter(
    (r: RoleItem) => !user.roles.some((ur) => ur.id === r.id),
  );
  const error = assign.error ?? remove.error;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Roles</CardTitle>
        <CardDescription>
          Organization-wide roles. Project roles are set per project.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Alert>{mutationErrorMessage(error)}</Alert> : null}
        <ul className="flex flex-wrap gap-1.5">
          {user.roles.length === 0 ? (
            <li className="text-sm text-muted-foreground">No roles</li>
          ) : null}
          {user.roles.map((role) => (
            <li key={role.id}>
              <Badge variant="secondary" className="py-1">
                {role.name}
                {canManage ? (
                  <button
                    type="button"
                    className="ml-1 rounded hover:text-destructive"
                    aria-label={`Remove ${role.name}`}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(role.id)}
                  >
                    <X />
                  </button>
                ) : null}
              </Badge>
            </li>
          ))}
        </ul>
        {canManage && user.status !== 'DEACTIVATED' ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (roleId) assign.mutate(roleId, { onSuccess: () => setRoleId('') });
            }}
          >
            <label className="flex-1">
              <span className="sr-only">Role to add</span>
              <Select value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                <option value="">Add a role…</option>
                {available.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </label>
            <Button
              type="submit"
              variant="outline"
              size="icon"
              aria-label="Add role"
              disabled={!roleId || assign.isPending}
            >
              <Plus />
            </Button>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}

function AccessCard({ user }: { user: UserDetail }) {
  const me = useCurrentUser();
  const canDeactivate = useCan('users.deactivate');
  const canUpdate = useCan('users.update');
  const setStatus = useSetUserStatus(user.id);
  const revoke = useRevokeUserSessions(user.id);
  const resetTwoFactor = useResetTwoFactor(user.id);
  const issuePassword = useIssueTemporaryPassword(user.id);
  const isSelf = me.id === user.id;
  const [message, setMessage] = useState<string | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const error = setStatus.error ?? revoke.error ?? resetTwoFactor.error ?? issuePassword.error;
  const canIssuePassword = canUpdate && !isSelf && user.status !== 'DEACTIVATED';

  return (
    <Card>
      <CardHeader>
        <CardTitle>Access</CardTitle>
        <CardDescription>Last sign-in: {formatDateTime(user.lastLoginAt)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Alert>{mutationErrorMessage(error)}</Alert> : null}
        {message ? <Alert variant="success">{message}</Alert> : null}
        {temporaryPassword ? (
          <div className="space-y-2">
            <Alert variant="success">
              Share this temporary password with {user.name}. They must change it after signing in.
            </Alert>
            <CopyField id="reset-email" label="Email" value={user.email} />
            <CopyField id="reset-password" label="Temporary password" value={temporaryPassword} />
          </div>
        ) : null}
        {!canDeactivate && !canIssuePassword ? (
          <p className="text-sm text-muted-foreground">You can view access but not change it.</p>
        ) : isSelf && !canIssuePassword ? (
          <p className="text-sm text-muted-foreground">You cannot deactivate your own account.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {canIssuePassword ? (
              <Button
                variant="outline"
                disabled={issuePassword.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      `Issue a new temporary password for ${user.name}? They are signed out everywhere and must change it after signing in.`,
                    )
                  ) {
                    issuePassword.mutate(undefined, {
                      onSuccess: (result) => {
                        setTemporaryPassword(result.temporaryPassword);
                        setMessage(null);
                      },
                    });
                  }
                }}
              >
                <KeyRound /> Issue temporary password
              </Button>
            ) : null}
            {canDeactivate && !isSelf ? (
              user.status === 'DEACTIVATED' ? (
                <Button
                  variant="outline"
                  disabled={setStatus.isPending}
                  onClick={() =>
                    setStatus.mutate('ACTIVE', {
                      onSuccess: () => setMessage('Employee reactivated.'),
                    })
                  }
                >
                  <UserCheck /> Reactivate
                </Button>
              ) : (
                <Button
                  variant="destructive"
                  disabled={setStatus.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Deactivate ${user.name}? They are signed out everywhere and cannot sign in. Their history is kept.`,
                      )
                    ) {
                      setStatus.mutate('DEACTIVATED', {
                        onSuccess: () => setMessage('Employee deactivated and signed out.'),
                      });
                    }
                  }}
                >
                  <UserX /> Deactivate
                </Button>
              )
            ) : null}
            {canDeactivate && !isSelf && user.status === 'ACTIVE' ? (
              <Button
                variant="outline"
                disabled={revoke.isPending}
                onClick={() =>
                  revoke.mutate(undefined, {
                    onSuccess: (r) =>
                      setMessage(
                        `Signed out of ${r.revoked} session${r.revoked === 1 ? '' : 's'}.`,
                      ),
                  })
                }
              >
                <LogOut /> Sign out all devices
              </Button>
            ) : null}
            {canDeactivate && !isSelf && user.twoFactorEnabled ? (
              <Button
                variant="outline"
                disabled={resetTwoFactor.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      `Turn off two-step sign-in for ${user.name}? Only do this after confirming who is asking, for example a lost phone. They can set it up again from My profile.`,
                    )
                  ) {
                    resetTwoFactor.mutate(undefined, {
                      onSuccess: () =>
                        setMessage(
                          'Two-step sign-in turned off. They can sign in with their password.',
                        ),
                    });
                  }
                }}
              >
                <ShieldOff /> Reset two-step sign-in
              </Button>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
