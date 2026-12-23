import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { TeamDetailView } from '@/features/teams/team-views';

export const metadata: Metadata = { title: 'Team · Administration' };

type Props = { params: Promise<{ id: string }> };

export default async function AdminTeamPage({ params }: Props) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <TeamDetailView teamId={id} basePath="/admin/teams" />;
}
