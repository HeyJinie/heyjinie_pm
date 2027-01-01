import type { Metadata } from 'next';
import { SprintOverviewAdmin } from '@/features/admin/sprint-overview';

export const metadata: Metadata = { title: 'Sprint overview · Administration' };

export default function AdminSprintsPage() {
  return <SprintOverviewAdmin />;
}
