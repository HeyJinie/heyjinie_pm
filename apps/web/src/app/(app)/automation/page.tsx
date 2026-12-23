import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { AutomationView } from '@/features/platform/automation-view';

export const metadata: Metadata = { title: 'Automation' };

export default function AutomationPage() {
  return (
    <>
      <PageHeader
        title="Automation"
        description="Rules that react to ticket, sprint and GitHub events."
      />
      <AutomationView />
    </>
  );
}
