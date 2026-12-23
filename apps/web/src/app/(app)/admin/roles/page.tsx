import type { Metadata } from 'next';
import { RolesAdmin } from '@/features/admin/roles-admin';

export const metadata: Metadata = { title: 'Roles · Administration' };

export default function AdminRolesPage() {
  return <RolesAdmin />;
}
