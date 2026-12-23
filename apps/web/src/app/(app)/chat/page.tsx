import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { ChatView } from '@/features/chat/chat-view';

export const metadata: Metadata = { title: 'Team Chat' };

export default function ChatPage() {
  return (
    <>
      <PageHeader title="Team Chat" description="Project, team and direct conversations." />
      <ChatView />
    </>
  );
}
