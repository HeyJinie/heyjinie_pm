import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { AiView } from '@/features/platform/ai-view';

export const metadata: Metadata = { title: 'AI Assistant' };

export default function AiPage() {
  return (
    <>
      <PageHeader title="AI Assistant" description="Permission-aware drafting and summaries." />
      <AiView />
    </>
  );
}
