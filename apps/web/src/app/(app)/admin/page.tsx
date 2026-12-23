import { redirect } from 'next/navigation';
import { firstAdminTab } from '@/features/admin/tabs';
import { getSession } from '@/lib/session.server';

export default async function AdminIndex() {
  const session = await getSession();
  redirect(session.status === 'authenticated' ? firstAdminTab(session.user.permissions) : '/login');
}
