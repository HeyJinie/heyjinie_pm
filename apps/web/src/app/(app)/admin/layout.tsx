import type { ReactNode } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { PermissionDeniedState } from '@/components/states/states';
import { AdminTabs } from '@/features/admin/admin-tabs';
import { hasAnyPermission } from '@/lib/permissions';
import { ADMIN_PERMISSIONS } from '@/lib/navigation';
import { getSession } from '@/lib/session.server';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  const allowed =
    session.status === 'authenticated' && hasAnyPermission(session.user, ADMIN_PERMISSIONS);

  return (
    <>
      <PageHeader
        title="Administration"
        description="Employees, access, departments, teams, organization settings and the audit log."
      />
      {allowed ? (
        <>
          <AdminTabs />
          <div className="mt-6">{children}</div>
        </>
      ) : (
        <PermissionDeniedState description="Administration is available to organization administrators." />
      )}
    </>
  );
}
