import type { Metadata } from 'next';
import { BacklogHome } from '@/features/scrum/backlog-view';

export const metadata: Metadata = { title: 'Backlog' };

export default function BacklogPage() {
  return <BacklogHome />;
}
