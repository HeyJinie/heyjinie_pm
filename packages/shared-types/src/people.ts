import type { PermissionKey } from './permissions';

export type UserStatus = 'INVITED' | 'ACTIVE' | 'DEACTIVATED';
export type EmploymentType = 'FULL_TIME' | 'PART_TIME' | 'CONTRACTOR' | 'INTERN';

export interface UserRef {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

export interface RoleRef {
  id: string;
  key: string;
  name: string;
}

export interface UserListItem extends UserRef {
  status: UserStatus;
  designation: string | null;
  department: { id: string; name: string } | null;
  roles: RoleRef[];
  lastLoginAt: string | null;
}

export interface UserDetail extends UserListItem {
  timezone: string;
  manager: UserRef | null;
  employmentType: EmploymentType | null;
  joinedOn: string | null;
  workingDays: number[];
  workDayStart: string | null;
  workDayEnd: string | null;
  skills: string[];
  teams: { id: string; name: string; teamRole: string | null }[];
  createdAt: string;
  /** Two-step sign-in is on (P1-10). Never the secret itself. */
  twoFactorEnabled: boolean;
}

export interface DepartmentItem {
  id: string;
  name: string;
  description: string | null;
  head: UserRef | null;
  isActive: boolean;
  memberCount: number;
}

export interface TeamListItem {
  id: string;
  name: string;
  description: string | null;
  lead: UserRef | null;
  capacityMinutesPerWeek: number | null;
  isActive: boolean;
  memberCount: number;
}

export interface TeamDetail extends TeamListItem {
  members: (UserRef & { teamRole: string | null; joinedAt: string; status: UserStatus })[];
}

export interface PermissionItem {
  key: PermissionKey;
  category: string;
  description: string;
}

export interface RoleItem {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: PermissionKey[];
  userCount: number;
}

export interface OrganizationSettings {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  timezone: string;
  locale: string;
  workingDays: number[];
  workDayStart: string;
  workDayEnd: string;
  dateFormat: string;
}
