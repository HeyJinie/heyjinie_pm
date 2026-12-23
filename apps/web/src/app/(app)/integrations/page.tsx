import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { IntegrationsView } from '@/features/platform/integrations-view';

export const metadata: Metadata = { title: 'Integrations' };

export default function IntegrationsPage() {
  return (
    <>
      <PageHeader
        title="Integrations"
        description="GitHub App installation and repository mapping."
      />
      <IntegrationsView />
    </>
  );
}
