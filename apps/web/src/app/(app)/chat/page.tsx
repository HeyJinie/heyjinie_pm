import type { Metadata } from 'next';
import { ChatView } from '@/features/chat/chat-view';

export const metadata: Metadata = { title: 'Team Chat' };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ChatPage({ searchParams }: Props) {
  const params = await searchParams;
  const channel = typeof params.channel === 'string' ? params.channel : undefined;
  return <ChatView key={channel ?? 'chat'} initialChannelId={channel} />;
}
