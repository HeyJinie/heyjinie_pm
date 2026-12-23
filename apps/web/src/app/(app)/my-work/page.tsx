import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { MyWorkView } from '@/features/my-work/my-work';

export const metadata: Metadata = { title: 'My Work' };

export default function MyWorkPage() {
  return (
    <>
      <PageHeader
        title="My Work"
        description="Assigned, reported and watched tickets, plus recently viewed work, time and due dates."
      />
      <MyWorkView />
    </>
  );
}
