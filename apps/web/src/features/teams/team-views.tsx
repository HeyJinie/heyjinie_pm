'use client';

import type { TeamDetail, TeamListItem } from '@hey/shared-types';
import { ArrowLeft, Plus, UsersRound, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { EmptyState } from '@/components/states/states';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import {
  useAddTeamMember,
  usePeoplePicker,
  useRemoveTeamMember,
  useSaveTeam,
  useTeam,
  useTeams,
} from '@/features/people/api';
import {
  formatMinutes,
  hoursToMinutes,
  STATUS_LABEL,
  STATUS_VARIANT,
} from '@/features/people/format';
import { UserAvatar } from '@/features/people/user-avatar';
import { useCan } from '@/lib/current-user';

/** Team list. `basePath` decides whether rows open the directory or admin view. */
export function TeamList({ basePath }: { basePath: '/teams' | '/admin/teams' }) {
  const teams = useTeams();
  const canManage = useCan('teams.manage') && basePath === '/admin/teams';
  const [creating, setCreating] = useState(false);

  return (
    <Card>
      {canManage ? (
        <div className="flex border-b p-3">
          <Button className="ml-auto" onClick={() => setCreating(true)}>
            <Plus /> New team
          </Button>
        </div>
      ) : null}
      <QueryState query={teams}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState
              icon={UsersRound}
              title="No teams yet"
              description={
                canManage
                  ? 'Create a team to group people who work together.'
                  : 'Teams will appear here once an administrator creates them.'
              }
            />
          ) : (
            <Table>
              <THead>
                <tr>
                  <TH>Team</TH>
                  <TH>Lead</TH>
                  <TH>Members</TH>
                  <TH className="hidden md:table-cell">Weekly capacity</TH>
                  <TH className="hidden sm:table-cell">Status</TH>
                </tr>
              </THead>
              <TBody>
                {list.map((team: TeamListItem) => (
                  <TR key={team.id}>
                    <TD>
                      <Link href={`${basePath}/${team.id}`} className="font-medium hover:underline">
                        {team.name}
                      </Link>
                      {team.description ? (
                        <p className="text-xs text-muted-foreground">{team.description}</p>
                      ) : null}
                    </TD>
                    <TD>{team.lead?.name ?? '—'}</TD>
                    <TD className="tabular-nums">{team.memberCount}</TD>
                    <TD className="hidden tabular-nums md:table-cell">
                      {formatMinutes(team.capacityMinutesPerWeek)}
                    </TD>
                    <TD className="hidden sm:table-cell">
                      <Badge variant={team.isActive ? 'success' : 'outline'}>
                        {team.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )
        }
      </QueryState>
      {creating ? <TeamDialog team={null} onClose={() => setCreating(false)} /> : null}
    </Card>
  );
}

export function TeamDetailView({
  teamId,
  basePath,
}: {
  teamId: string;
  basePath: '/teams' | '/admin/teams';
}) {
  const team = useTeam(teamId);
  const canManage = useCan('teams.manage') && basePath === '/admin/teams';
  const [editing, setEditing] = useState(false);

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" asChild>
        <Link href={basePath}>
          <ArrowLeft /> All teams
        </Link>
      </Button>
      <QueryState query={team}>
        {(data) => (
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="h-fit">
              <CardHeader>
                <CardTitle>{data.name}</CardTitle>
                <CardDescription>{data.description ?? 'No description.'}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p>
                  <span className="text-muted-foreground">Lead:</span> {data.lead?.name ?? 'None'}
                </p>
                <p>
                  <span className="text-muted-foreground">Weekly capacity:</span>{' '}
                  {formatMinutes(data.capacityMinutesPerWeek)}
                </p>
                <p>
                  <span className="text-muted-foreground">Active members:</span> {data.memberCount}
                </p>
                <p className="text-xs text-muted-foreground">
                  Workload appears once tickets are live. Project links are on each project’s
                  Members tab.
                </p>
                {canManage ? (
                  <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                    Edit team
                  </Button>
                ) : null}
              </CardContent>
            </Card>
            <div className="lg:col-span-2">
              <Members team={data} canManage={canManage} />
            </div>
            {editing ? <TeamDialog team={data} onClose={() => setEditing(false)} /> : null}
          </div>
        )}
      </QueryState>
    </div>
  );
}

function Members({ team, canManage }: { team: TeamDetail; canManage: boolean }) {
  const people = usePeoplePicker();
  const add = useAddTeamMember(team.id);
  const remove = useRemoveTeamMember(team.id);
  const [userId, setUserId] = useState('');
  const [teamRole, setTeamRole] = useState('');
  const candidates = (people.data?.items ?? []).filter(
    (p) => !team.members.some((m) => m.id === p.id),
  );
  const error = add.error ?? remove.error;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Members</CardTitle>
        <CardDescription>People can belong to several teams.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Alert>{mutationErrorMessage(error)}</Alert> : null}
        {canManage ? (
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!userId) return;
              add.mutate(
                { userId, teamRole: teamRole || null },
                {
                  onSuccess: () => {
                    setUserId('');
                    setTeamRole('');
                  },
                },
              );
            }}
          >
            <label className="min-w-48 flex-1">
              <span className="sr-only">Employee to add</span>
              <Select value={userId} onChange={(e) => setUserId(e.target.value)}>
                <option value="">Add an employee…</option>
                {candidates.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="w-40">
              <span className="sr-only">Role in team</span>
              <Input
                placeholder="Role in team"
                value={teamRole}
                onChange={(e) => setTeamRole(e.target.value)}
              />
            </label>
            <Button type="submit" disabled={!userId || add.isPending}>
              <Plus /> Add
            </Button>
          </form>
        ) : null}
        {team.members.length === 0 ? (
          <EmptyState icon={UsersRound} title="No members yet" className="py-6" />
        ) : (
          <ul className="divide-y">
            {team.members.map((m) => (
              <li key={m.id} className="flex items-center gap-3 py-2">
                <UserAvatar name={m.name} src={m.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {m.name}{' '}
                    {team.lead?.id === m.id ? <Badge variant="secondary">Lead</Badge> : null}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {m.teamRole ? `${m.teamRole} · ` : ''}
                    {m.email}
                  </p>
                </div>
                {m.status !== 'ACTIVE' ? (
                  <Badge variant={STATUS_VARIANT[m.status]}>{STATUS_LABEL[m.status]}</Badge>
                ) : null}
                {canManage && team.lead?.id !== m.id ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${m.name}`}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(m.id)}
                  >
                    <X />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function TeamDialog({ team, onClose }: { team: TeamDetail | null; onClose: () => void }) {
  const save = useSaveTeam();
  const people = usePeoplePicker();
  const [name, setName] = useState(team?.name ?? '');
  const [description, setDescription] = useState(team?.description ?? '');
  const [leadUserId, setLeadUserId] = useState(team?.lead?.id ?? '');
  const [capacityHours, setCapacityHours] = useState(
    team?.capacityMinutesPerWeek != null ? String(team.capacityMinutesPerWeek / 60) : '',
  );
  const capacity = hoursToMinutes(capacityHours);
  const capacityInvalid = Number.isNaN(capacity);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{team ? `Edit ${team.name}` : 'New team'}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (capacityInvalid) return;
            save.mutate(
              {
                id: team?.id,
                name,
                description: description || null,
                leadUserId: leadUserId || null,
                capacityMinutesPerWeek: capacity,
              },
              { onSuccess: onClose },
            );
          }}
        >
          {save.error ? <Alert>{mutationErrorMessage(save.error)}</Alert> : null}
          <FormField id="team-name" label="Name">
            {(f) => (
              <Input
                {...f}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
                required
              />
            )}
          </FormField>
          <FormField id="team-description" label="Description">
            {(f) => (
              <Textarea
                {...f}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            )}
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="team-lead" label="Team lead" hint="The lead is added as a member.">
              {(f) => (
                <Select {...f} value={leadUserId} onChange={(e) => setLeadUserId(e.target.value)}>
                  <option value="">None</option>
                  {people.data?.items.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>
            <FormField
              id="team-capacity"
              label="Weekly capacity (hours)"
              hint="For the whole team"
              error={capacityInvalid ? 'Enter a number of hours' : undefined}
            >
              {(f) => (
                <Input
                  {...f}
                  inputMode="decimal"
                  value={capacityHours}
                  onChange={(e) => setCapacityHours(e.target.value)}
                />
              )}
            </FormField>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name || capacityInvalid || save.isPending}>
              {save.isPending ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
