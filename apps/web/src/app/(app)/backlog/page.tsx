import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { BacklogHome } from '@/features/scrum/backlog-view';

export const metadata: Metadata = { title: 'Backlog' };

export default function BacklogPage() {
  return (
    <>
      <PageHeader
        title="Backlog"
        description="Ranked product backlogs across the projects you can see."
      />
      <BacklogHome />
    </>
  );
}
