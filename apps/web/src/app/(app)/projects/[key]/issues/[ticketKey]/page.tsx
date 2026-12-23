import { TicketDetailView } from '@/features/tickets/ticket-detail';

type Props = { params: Promise<{ key: string; ticketKey: string }> };

export default async function TicketDetailPage({ params }: Props) {
  const { ticketKey } = await params;
  return <TicketDetailView ticketKey={ticketKey} />;
}
