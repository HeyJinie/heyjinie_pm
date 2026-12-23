import type { Metadata } from 'next';
import { DepartmentsAdmin } from '@/features/admin/departments-admin';

export const metadata: Metadata = { title: 'Departments · Administration' };

export default function AdminDepartmentsPage() {
  return <DepartmentsAdmin />;
}
