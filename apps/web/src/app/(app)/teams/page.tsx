import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { TeamList } from '@/features/teams/team-views';

export const metadata: Metadata = { title: 'Teams' };

export default function TeamsPage() {
  return (
    <>
      <PageHeader title="Teams" description="Who works together, team leads and capacity." />
      <TeamList basePath="/teams" />
    </>
  );
}
