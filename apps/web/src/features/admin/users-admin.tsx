'use client';

import { PeopleTable } from '@/features/people/people-table';
import { useCan } from '@/lib/current-user';
import { CreateAccountDialog } from './create-account-dialog';

export function UsersAdmin() {
  const canCreate = useCan('users.create');

  return (
    <PeopleTable
      showStatusFilter
      hrefFor={(user) => `/admin/users/${user.id}`}
      actions={canCreate ? <CreateAccountDialog /> : null}
    />
  );
}
