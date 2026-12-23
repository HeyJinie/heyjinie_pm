import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { AnalyticsView } from '@/features/platform/analytics-view';

export const metadata: Metadata = { title: 'Analytics' };

export default function AnalyticsPage() {
  return (
    <>
      <PageHeader title="Analytics" description="Organization, project and team reports." />
      <AnalyticsView />
    </>
  );
}
