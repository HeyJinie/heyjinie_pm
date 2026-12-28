import type { Prisma } from '@prisma/client';
import type { UserDetail, UserListItem, UserRef } from '@hey/shared-types';

export const userRefSelect = { id: true, name: true, email: true, avatarUrl: true } as const;

export const userListSelect = {
  ...userRefSelect,
  status: true,
  designation: true,
  lastLoginAt: true,
  department: { select: { id: true, name: true } },
  roles: {
    select: { role: { select: { id: true, key: true, name: true } } },
    orderBy: { role: { name: 'asc' } },
  },
} satisfies Prisma.UserSelect;

export const userDetailSelect = {
  ...userListSelect,
  timezone: true,
  manager: { select: userRefSelect },
  employmentType: true,
  joinedOn: true,
  workingDays: true,
  workDayStart: true,
  workDayEnd: true,
  skills: true,
  createdAt: true,
  totpEnabledAt: true,
  teamMemberships: {
    select: { teamRole: true, team: { select: { id: true, name: true } } },
    orderBy: { team: { name: 'asc' } },
  },
} satisfies Prisma.UserSelect;

type ListRow = Prisma.UserGetPayload<{ select: typeof userListSelect }>;
type DetailRow = Prisma.UserGetPayload<{ select: typeof userDetailSelect }>;

export function toUserRef(row: UserRef): UserRef {
  return { id: row.id, name: row.name, email: row.email, avatarUrl: row.avatarUrl };
}

export function toUserListItem(row: ListRow): UserListItem {
  return {
    ...toUserRef(row),
    status: row.status,
    designation: row.designation,
    department: row.department,
    roles: row.roles.map((r) => r.role),
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
  };
}

export function toUserDetail(row: DetailRow): UserDetail {
  return {
    ...toUserListItem(row),
    timezone: row.timezone,
    manager: row.manager ? toUserRef(row.manager) : null,
    employmentType: row.employmentType,
    joinedOn: row.joinedOn ? row.joinedOn.toISOString().slice(0, 10) : null,
    workingDays: row.workingDays,
    workDayStart: row.workDayStart,
    workDayEnd: row.workDayEnd,
    skills: row.skills,
    teams: row.teamMemberships.map((m) => ({ ...m.team, teamRole: m.teamRole })),
    createdAt: row.createdAt.toISOString(),
    twoFactorEnabled: row.totpEnabledAt !== null,
  };
}
