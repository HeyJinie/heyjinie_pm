'use client';

import { PeopleTable } from './people-table';

/** Directory of active employees. Administration shows every status. */
export function EmployeeDirectory() {
  return <PeopleTable defaultStatus="ACTIVE" hrefFor={(user) => `/employees/${user.id}`} />;
}
