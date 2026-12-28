import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { BoardHome } from '@/features/scrum/board-view';

export const metadata: Metadata = { title: 'Board' };

export default function BoardPage() {
  return (
    <>
      <PageHeader title="Board" description="To Do, In Progress and Done." />
      <BoardHome />
    </>
  );
}
