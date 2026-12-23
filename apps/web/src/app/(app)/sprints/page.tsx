import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { SprintsHome } from '@/features/scrum/sprint-list';

export const metadata: Metadata = { title: 'Sprints' };

export default function SprintsPage() {
  return (
    <>
      <PageHeader title="Sprints" description="Planned, active and completed sprints." />
      <SprintsHome />
    </>
  );
}
