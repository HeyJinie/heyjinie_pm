'use client';

import type { UserDetail } from '@hey/shared-types';
import { ArrowLeft, Pencil } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { QueryState } from '@/components/states/query-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useCan } from '@/lib/current-user';
import { useUser } from './api';
import { STATUS_LABEL, STATUS_VARIANT, WEEKDAYS } from './format';
import { UserAvatar } from './user-avatar';

const EMPLOYMENT: Record<string, string> = {
  FULL_TIME: 'Full-time',
  PART_TIME: 'Part-time',
  CONTRACTOR: 'Contractor',
  INTERN: 'Intern',
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-2 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="col-span-2">{children}</dd>
    </div>
  );
}

/** Read-only employee profile for the directory (PRD 4.2 employee profile). */
export function EmployeeProfile({ userId }: { userId: string }) {
  const user = useUser(userId);
  const canEdit = useCan('users.update');

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" asChild>
        <Link href="/employees">
          <ArrowLeft /> Directory
        </Link>
      </Button>
      <QueryState query={user}>
        {(u: UserDetail) => (
          <Card className="max-w-3xl">
            <CardHeader className="flex-row flex-wrap items-center gap-4">
              <UserAvatar name={u.name} src={u.avatarUrl} size="lg" />
              <div className="min-w-0 flex-1">
                <CardTitle>{u.name}</CardTitle>
                <p className="text-sm text-muted-foreground">{u.designation ?? 'No designation'}</p>
              </div>
              <Badge variant={STATUS_VARIANT[u.status]}>{STATUS_LABEL[u.status]}</Badge>
              {canEdit ? (
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/admin/users/${u.id}`}>
                    <Pencil /> Edit
                  </Link>
                </Button>
              ) : null}
            </CardHeader>
            <CardContent>
              <dl className="divide-y">
                <Row label="Work email">
                  <a href={`mailto:${u.email}`} className="text-primary hover:underline">
                    {u.email}
                  </a>
                </Row>
                <Row label="Department">{u.department?.name ?? '—'}</Row>
                <Row label="Teams">
                  {u.teams.length ? u.teams.map((t) => t.name).join(', ') : '—'}
                </Row>
                <Row label="Manager">
                  {u.manager ? (
                    <Link href={`/employees/${u.manager.id}`} className="hover:underline">
                      {u.manager.name}
                    </Link>
                  ) : (
                    '—'
                  )}
                </Row>
                <Row label="Roles">{u.roles.map((r) => r.name).join(', ') || '—'}</Row>
                <Row label="Timezone">{u.timezone}</Row>
                <Row label="Working days">
                  {u.workingDays.length
                    ? WEEKDAYS.filter((d) => u.workingDays.includes(d.value))
                        .map((d) => d.short)
                        .join(', ')
                    : 'Organization default'}
                </Row>
                <Row label="Working hours">
                  {u.workDayStart && u.workDayEnd
                    ? `${u.workDayStart}–${u.workDayEnd}`
                    : 'Organization default'}
                </Row>
                <Row label="Employment">
                  {u.employmentType ? EMPLOYMENT[u.employmentType] : '—'}
                </Row>
                <Row label="Joined">{u.joinedOn ?? '—'}</Row>
                <Row label="Skills">
                  {u.skills.length ? (
                    <div className="flex flex-wrap gap-1">
                      {u.skills.map((s) => (
                        <Badge key={s} variant="secondary">
                          {s}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    '—'
                  )}
                </Row>
              </dl>
            </CardContent>
          </Card>
        )}
      </QueryState>
    </div>
  );
}
