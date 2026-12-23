import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { TicketCreateForm } from '@/features/tickets/ticket-create';

export const metadata: Metadata = { title: 'New ticket' };

type Props = { params: Promise<{ key: string }> };

export default async function NewTicketPage({ params }: Props) {
  const { key } = await params;
  return (
    <>
      <PageHeader
        title="New ticket"
        description="Create work in this project. The ticket key is assigned automatically."
      />
      <TicketCreateForm projectKey={key} />
    </>
  );
}
