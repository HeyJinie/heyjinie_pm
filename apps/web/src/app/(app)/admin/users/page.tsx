import type { Metadata } from 'next';
import { UsersAdmin } from '@/features/admin/users-admin';

export const metadata: Metadata = { title: 'Employees · Administration' };

export default function AdminUsersPage() {
  return <UsersAdmin />;
}
