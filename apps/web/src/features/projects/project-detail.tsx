'use client';

import type { ProjectDetail } from '@hey/shared-types';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { usePeoplePicker, useRoles, useTeams } from '@/features/people/api';
import { UserAvatar } from '@/features/people/user-avatar';
import {
  useAddProjectMember,
  useAddProjectTeam,
  useArchiveProject,
  useCreateComponent,
  useCreateMilestone,
  useProject,
  useProjectActivity,
  useRemoveProjectMember,
  useRemoveProjectTeam,
  useRestoreProject,
  useUpdateProject,
  useUpdateProjectMember,
} from './api';
import { formatDateTime } from '@/lib/datetime';
import { BacklogView } from '@/features/scrum/backlog-view';
import { BoardView } from '@/features/scrum/board-view';
import { ProjectSprints } from '@/features/scrum/sprint-list';
import { TicketList } from '@/features/tickets/ticket-list';
import { WorkflowSettings } from '@/features/tickets/workflow-settings';
import { TemplateSettings } from '@/features/tickets/template-settings';
import { PROJECT_PRIORITY_LABEL, PROJECT_STATUS_LABEL, PROJECT_STATUS_VARIANT } from './format';

const TABS = [
  { href: '', label: 'Overview' },
  { href: '/tickets', label: 'Tickets' },
  { href: '/backlog', label: 'Backlog' },
  { href: '/board', label: 'Board' },
  { href: '/sprints', label: 'Sprints' },
  { href: '/members', label: 'Members' },
  { href: '/components', label: 'Components' },
  { href: '/workflow', label: 'Workflow' },
  { href: '/templates', label: 'Templates' },
  { href: '/settings', label: 'Settings' },
] as const;

export function ProjectDetailView({
  projectKey,
  tab,
}: {
  projectKey: string;
  tab:
    | 'overview'
    | 'tickets'
    | 'backlog'
    | 'board'
    | 'sprints'
    | 'members'
    | 'components'
    | 'workflow'
    | 'templates'
    | 'settings';
}) {
  const project = useProject(projectKey);

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" asChild>
        <Link href="/projects">
          <ArrowLeft /> All projects
        </Link>
      </Button>
      <QueryState query={project}>
        {(data) => (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-mono text-sm text-muted-foreground">{data.key}</p>
                <h1 className="text-2xl font-semibold tracking-tight">{data.name}</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  {data.description ?? 'No description.'}
                </p>
              </div>
              <Badge variant={PROJECT_STATUS_VARIANT[data.status]}>
                {PROJECT_STATUS_LABEL[data.status]}
              </Badge>
            </div>
            <nav className="flex flex-wrap gap-2 border-b pb-2">
              {TABS.map((item) => {
                const href = `/projects/${data.key}${item.href}`;
                const active = (tab === 'overview' && item.href === '') || item.href === `/${tab}`;
                return (
                  <Link
                    key={item.label}
                    href={href}
                    className={`rounded-md px-3 py-1.5 text-sm ${
                      active ? 'bg-secondary font-medium' : 'text-muted-foreground hover:bg-accent'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            {tab === 'overview' ? <Overview data={data} /> : null}
            {tab === 'tickets' ? <TicketList projectKey={data.key} /> : null}
            {tab === 'backlog' ? <BacklogView projectKey={data.key} /> : null}
            {tab === 'board' ? <BoardView projectKey={data.key} /> : null}
            {tab === 'sprints' ? <ProjectSprints projectKey={data.key} /> : null}
            {tab === 'members' ? <Members data={data} /> : null}
            {tab === 'components' ? <Components data={data} /> : null}
            {tab === 'workflow' ? <WorkflowSettings projectKey={data.key} /> : null}
            {tab === 'templates' ? <TemplateSettings projectKey={data.key} /> : null}
            {tab === 'settings' ? <Settings data={data} /> : null}
          </>
        )}
      </QueryState>
    </div>
  );
}

function Overview({ data }: { data: ProjectDetail }) {
  const activity = useProjectActivity(data.key);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Overview</CardTitle>
          <CardDescription>Owner, manager, dates and delivery details.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
          <p>
            <span className="text-muted-foreground">Owner:</span> {data.owner.name}
          </p>
          <p>
            <span className="text-muted-foreground">Manager:</span> {data.manager.name}
          </p>
          <p>
            <span className="text-muted-foreground">Priority:</span>{' '}
            {PROJECT_PRIORITY_LABEL[data.priority]}
          </p>
          <p>
            <span className="text-muted-foreground">Visibility:</span>{' '}
            {data.visibility === 'PRIVATE' ? 'Private' : 'Organization'}
          </p>
          <p>
            <span className="text-muted-foreground">Start:</span> {data.startDate ?? '—'}
          </p>
          <p>
            <span className="text-muted-foreground">Target end:</span> {data.targetEndDate ?? '—'}
          </p>
          <p className="sm:col-span-2">
            <Link href={`/projects/${data.key}/tickets`} className="text-sm hover:underline">
              Open tickets
            </Link>
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Activity</CardTitle>
        </CardHeader>
        <CardContent>
          <QueryState query={activity}>
            {(items) =>
              items.length === 0 ? (
                <p className="text-sm text-muted-foreground">No activity yet.</p>
              ) : (
                <ul className="space-y-3 text-sm">
                  {items.map((item) => (
                    <li key={item.id}>
                      <p>{item.summary}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.actor?.name ?? 'System'} · {formatDateTime(item.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )
            }
          </QueryState>
        </CardContent>
      </Card>
    </div>
  );
}

function Members({ data }: { data: ProjectDetail }) {
  const canManage =
    data.permissions.includes('projects.manage_members') && data.status !== 'ARCHIVED';
  const people = usePeoplePicker();
  const roles = useRoles();
  const teams = useTeams();
  const addMember = useAddProjectMember(data.key);
  const updateMember = useUpdateProjectMember(data.key);
  const removeMember = useRemoveProjectMember(data.key);
  const addTeam = useAddProjectTeam(data.key);
  const removeTeam = useRemoveProjectTeam(data.key);
  const [userId, setUserId] = useState('');
  const [roleId, setRoleId] = useState('');
  const [teamId, setTeamId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const memberIds = new Set(data.members.map((member) => member.id));
  const linkedTeamIds = new Set(data.teams.map((team) => team.id));

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(mutationErrorMessage(err));
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
          <CardDescription>A person can hold a different role on each project.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? <Alert>{error}</Alert> : null}
          {canManage ? (
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!userId || !roleId) return;
                void run(() => addMember.mutateAsync({ userId, roleId })).then(() => {
                  setUserId('');
                });
              }}
            >
              <Select
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="min-w-48"
              >
                <option value="">Add an employee…</option>
                {(people.data?.items ?? [])
                  .filter((user) => !memberIds.has(user.id))
                  .map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name}
                    </option>
                  ))}
              </Select>
              <Select value={roleId} onChange={(e) => setRoleId(e.target.value)} className="w-48">
                <option value="">Project role…</option>
                {(roles.data ?? []).map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </Select>
              <Button type="submit" disabled={!userId || !roleId || addMember.isPending}>
                Add
              </Button>
            </form>
          ) : null}
          <ul className="divide-y">
            {data.members.map((member) => (
              <li key={member.id} className="flex items-center gap-3 py-2">
                <UserAvatar name={member.name} src={member.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{member.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                </div>
                {canManage ? (
                  <Select
                    value={member.role.id}
                    onChange={(e) =>
                      void run(() =>
                        updateMember.mutateAsync({ userId: member.id, roleId: e.target.value }),
                      )
                    }
                    className="w-40"
                  >
                    {(roles.data ?? []).map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span className="text-sm text-muted-foreground">{member.role.name}</span>
                )}
                {canManage ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void run(() => removeMember.mutateAsync(member.id))}
                  >
                    Remove
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Teams</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {canManage ? (
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!teamId) return;
                void run(() => addTeam.mutateAsync(teamId)).then(() => setTeamId(''));
              }}
            >
              <Select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                <option value="">Link a team…</option>
                {(teams.data ?? [])
                  .filter((team) => team.isActive && !linkedTeamIds.has(team.id))
                  .map((team) => (
                    <option key={team.id} value={team.id}>
                      {team.name}
                    </option>
                  ))}
              </Select>
              <Button type="submit" disabled={!teamId || addTeam.isPending}>
                Add
              </Button>
            </form>
          ) : null}
          <ul className="divide-y">
            {data.teams.map((team) => (
              <li key={team.id} className="flex items-center justify-between py-2 text-sm">
                <Link href={`/teams/${team.id}`} className="hover:underline">
                  {team.name}
                </Link>
                {canManage ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void run(() => removeTeam.mutateAsync(team.id))}
                  >
                    Remove
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

function Components({ data }: { data: ProjectDetail }) {
  const canEdit = data.permissions.includes('projects.update') && data.status !== 'ARCHIVED';
  const createComponent = useCreateComponent(data.key);
  const createMilestone = useCreateMilestone(data.key);
  const [componentName, setComponentName] = useState('');
  const [milestoneName, setMilestoneName] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(mutationErrorMessage(err));
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {error ? (
        <div className="lg:col-span-2">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Components</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {canEdit ? (
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!componentName.trim()) return;
                void run(() => createComponent.mutateAsync({ name: componentName })).then(() =>
                  setComponentName(''),
                );
              }}
            >
              <Input
                value={componentName}
                onChange={(e) => setComponentName(e.target.value)}
                placeholder="Component name"
              />
              <Button type="submit" disabled={createComponent.isPending}>
                Add
              </Button>
            </form>
          ) : null}
          <ul className="divide-y text-sm">
            {data.components.map((component) => (
              <li key={component.id} className="py-2">
                <p className="font-medium">{component.name}</p>
                <p className="text-muted-foreground">{component.lead?.name ?? 'No lead'}</p>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Milestones</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {canEdit ? (
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!milestoneName.trim()) return;
                void run(() =>
                  createMilestone.mutateAsync({
                    name: milestoneName,
                    dueDate: dueDate || null,
                  }),
                ).then(() => {
                  setMilestoneName('');
                  setDueDate('');
                });
              }}
            >
              <Input
                value={milestoneName}
                onChange={(e) => setMilestoneName(e.target.value)}
                placeholder="Milestone name"
              />
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              <Button type="submit" disabled={createMilestone.isPending}>
                Add
              </Button>
            </form>
          ) : null}
          <ul className="divide-y text-sm">
            {data.milestones.map((milestone) => (
              <li key={milestone.id} className="py-2">
                <p className="font-medium">{milestone.name}</p>
                <p className="text-muted-foreground">
                  {milestone.status} · {milestone.dueDate ?? 'No due date'}
                </p>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

function Settings({ data }: { data: ProjectDetail }) {
  const canEdit = data.permissions.includes('projects.update') && data.status !== 'ARCHIVED';
  const canArchive = data.permissions.includes('projects.archive');
  const update = useUpdateProject(data.key);
  const archive = useArchiveProject(data.key);
  const restore = useRestoreProject(data.key);
  const people = usePeoplePicker();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function onSubmit(formData: FormData) {
    setError(null);
    setSaved(false);
    try {
      await update.mutateAsync({
        name: String(formData.get('name') ?? ''),
        description: String(formData.get('description') ?? ''),
        ownerId: String(formData.get('ownerId') ?? ''),
        managerId: String(formData.get('managerId') ?? ''),
        startDate: String(formData.get('startDate') ?? '') || null,
        targetEndDate: String(formData.get('targetEndDate') ?? '') || null,
        priority: String(formData.get('priority') ?? data.priority),
        status: String(formData.get('status') ?? data.status),
        visibility: String(formData.get('visibility') ?? data.visibility),
      });
      setSaved(true);
    } catch (err) {
      setError(mutationErrorMessage(err));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Settings</CardTitle>
        <CardDescription>The project key cannot be changed after creation.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? <Alert>{error}</Alert> : null}
        {saved ? <Alert variant="success">Project settings saved.</Alert> : null}
        <form action={onSubmit} className="grid gap-4 md:grid-cols-2">
          <label className="space-y-1.5 text-sm">
            Name
            <Input name="name" defaultValue={data.name} disabled={!canEdit} />
          </label>
          <label className="space-y-1.5 text-sm">
            Key
            <Input value={data.key} disabled />
          </label>
          <label className="space-y-1.5 text-sm md:col-span-2">
            Description
            <Input name="description" defaultValue={data.description ?? ''} disabled={!canEdit} />
          </label>
          <label className="space-y-1.5 text-sm">
            Owner
            <Select
              key={`owner-${data.owner.id}-${people.data ? 'ready' : 'wait'}`}
              name="ownerId"
              defaultValue={data.owner.id}
              disabled={!canEdit}
            >
              {(people.data?.items ?? []).map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="space-y-1.5 text-sm">
            Manager
            <Select
              key={`manager-${data.manager.id}-${people.data ? 'ready' : 'wait'}`}
              name="managerId"
              defaultValue={data.manager.id}
              disabled={!canEdit}
            >
              {(people.data?.items ?? []).map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="space-y-1.5 text-sm">
            Start date
            <Input
              name="startDate"
              type="date"
              defaultValue={data.startDate ?? ''}
              disabled={!canEdit}
            />
          </label>
          <label className="space-y-1.5 text-sm">
            Target end date
            <Input
              name="targetEndDate"
              type="date"
              defaultValue={data.targetEndDate ?? ''}
              disabled={!canEdit}
            />
          </label>
          <label className="space-y-1.5 text-sm">
            Priority
            <Select name="priority" defaultValue={data.priority} disabled={!canEdit}>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </Select>
          </label>
          <label className="space-y-1.5 text-sm">
            Status
            <Select
              name="status"
              defaultValue={data.status === 'ARCHIVED' ? 'ACTIVE' : data.status}
              disabled={!canEdit}
            >
              <option value="PLANNING">Planning</option>
              <option value="ACTIVE">Active</option>
              <option value="ON_HOLD">On hold</option>
              <option value="COMPLETED">Completed</option>
            </Select>
          </label>
          <label className="space-y-1.5 text-sm">
            Visibility
            <Select name="visibility" defaultValue={data.visibility} disabled={!canEdit}>
              <option value="PRIVATE">Private</option>
              <option value="ORGANIZATION">Organization</option>
            </Select>
          </label>
          {canEdit ? (
            <div className="md:col-span-2">
              <Button type="submit" disabled={update.isPending}>
                Save settings
              </Button>
            </div>
          ) : null}
        </form>
        {canArchive ? (
          <div className="border-t pt-4">
            {data.status === 'ARCHIVED' ? (
              <Button
                variant="outline"
                onClick={() =>
                  void restore.mutateAsync().catch((err) => setError(mutationErrorMessage(err)))
                }
              >
                Restore project
              </Button>
            ) : (
              <Button
                variant="destructive"
                onClick={() =>
                  void archive.mutateAsync().catch((err) => setError(mutationErrorMessage(err)))
                }
              >
                Archive project
              </Button>
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
