import type { Metadata } from 'next';
import { TeamList } from '@/features/teams/team-views';

export const metadata: Metadata = { title: 'Teams · Administration' };

export default function AdminTeamsPage() {
  return <TeamList basePath="/admin/teams" />;
}
