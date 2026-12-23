'use client';

import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { PeopleTable } from '@/features/people/people-table';
import { useCan } from '@/lib/current-user';
import { InviteDialog } from './invite-dialog';

export function UsersAdmin() {
  const canInvite = useCan('users.create');
  const [invited, setInvited] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      {invited ? (
        <Alert variant="success">
          Invitation sent to {invited}. In local development, open the email in Mailpit at
          http://localhost:8025.
        </Alert>
      ) : null}
      <PeopleTable
        showStatusFilter
        hrefFor={(user) => `/admin/users/${user.id}`}
        actions={canInvite ? <InviteDialog onInvited={setInvited} /> : null}
      />
    </div>
  );
}
