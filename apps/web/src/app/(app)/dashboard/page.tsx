import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { DashboardHome } from '@/features/dashboard/dashboard-home';
import { getSession } from '@/lib/session.server';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const session = await getSession();
  const firstName =
    session.status === 'authenticated' ? session.user.name.split(/\s+/)[0] : undefined;
  return (
    <>
      <PageHeader
        title={firstName ? `Welcome, ${firstName}` : 'Dashboard'}
        description="Assigned work, deadlines, active projects and recent activity."
      />
      <DashboardHome />
    </>
  );
}
