'use client';

import type { UserListItem } from '@hey/shared-types';
import { Search, Users } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useState, type ReactNode } from 'react';
import { QueryState } from '@/components/states/query-state';
import { EmptyState } from '@/components/states/states';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useDepartments, useUsers, type UserFilters } from './api';
import { formatDateTime, STATUS_LABEL, STATUS_VARIANT } from './format';
import { PaginationBar } from './pagination-bar';
import { UserAvatar } from './user-avatar';

/**
 * Searchable, filterable, paginated employee table. Used by the directory
 * (read-only) and by Administration (rows link to the editor).
 */
export function PeopleTable({
  hrefFor,
  showStatusFilter = false,
  defaultStatus,
  actions,
}: {
  hrefFor: (user: UserListItem) => string;
  showStatusFilter?: boolean;
  defaultStatus?: string;
  actions?: ReactNode;
}) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(defaultStatus ?? '');
  const [departmentId, setDepartmentId] = useState('');
  const [page, setPage] = useState(1);
  const search = useDeferredValue(q);
  const filters: UserFilters = {
    q: search,
    status,
    departmentId,
    page,
    pageSize: 25,
    sort: 'name:asc',
  };
  const users = useUsers(filters);
  const departments = useDepartments();

  const resetPage =
    <T,>(set: (v: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };

  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3 border-b p-3">
        <label className="relative min-w-48 flex-1">
          <span className="sr-only">Search employees</span>
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            className="pl-8"
            placeholder="Search by name, email or designation"
            value={q}
            onChange={(e) => resetPage(setQ)(e.target.value)}
          />
        </label>
        <label className="w-44">
          <span className="sr-only">Department</span>
          <Select value={departmentId} onChange={(e) => resetPage(setDepartmentId)(e.target.value)}>
            <option value="">All departments</option>
            {departments.data?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </label>
        {showStatusFilter ? (
          <label className="w-40">
            <span className="sr-only">Status</span>
            <Select value={status} onChange={(e) => resetPage(setStatus)(e.target.value)}>
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INVITED">Invited</option>
              <option value="DEACTIVATED">Deactivated</option>
            </Select>
          </label>
        ) : null}
        {actions ? <div className="ml-auto">{actions}</div> : null}
      </div>

      <QueryState query={users}>
        {({ items, pagination }) =>
          items.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No employees found"
              description={
                q || departmentId || status
                  ? 'Try a different search or filter.'
                  : 'Create an account for your first colleague to get started.'
              }
            />
          ) : (
            <>
              <Table aria-busy={users.isFetching}>
                <THead>
                  <tr>
                    <TH>Name</TH>
                    <TH className="hidden md:table-cell">Department</TH>
                    <TH className="hidden lg:table-cell">Roles</TH>
                    <TH>Status</TH>
                    <TH className="hidden xl:table-cell">Last sign-in</TH>
                  </tr>
                </THead>
                <TBody>
                  {items.map((user) => (
                    <TR key={user.id}>
                      <TD>
                        <Link
                          href={hrefFor(user)}
                          className="flex items-center gap-3 rounded focus-visible:outline-2"
                        >
                          <UserAvatar name={user.name} src={user.avatarUrl} />
                          <span className="min-w-0">
                            <span className="block truncate font-medium hover:underline">
                              {user.name}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {user.designation ? `${user.designation} · ` : ''}
                              {user.email}
                            </span>
                          </span>
                        </Link>
                      </TD>
                      <TD className="hidden md:table-cell">{user.department?.name ?? '—'}</TD>
                      <TD className="hidden lg:table-cell">
                        <div className="flex flex-wrap gap-1">
                          {user.roles.length === 0 ? (
                            <span className="text-muted-foreground">None</span>
                          ) : null}
                          {user.roles.map((r) => (
                            <Badge key={r.id} variant="secondary">
                              {r.name}
                            </Badge>
                          ))}
                        </div>
                      </TD>
                      <TD>
                        <Badge variant={STATUS_VARIANT[user.status]}>
                          {STATUS_LABEL[user.status]}
                        </Badge>
                      </TD>
                      <TD className="hidden text-muted-foreground xl:table-cell">
                        {formatDateTime(user.lastLoginAt)}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
              <PaginationBar pagination={pagination} onPage={setPage} />
            </>
          )
        }
      </QueryState>
    </Card>
  );
}
