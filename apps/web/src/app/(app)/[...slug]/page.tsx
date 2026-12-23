import { CalendarClock } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/states/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { findNavItem, isAvailable } from '@/lib/navigation';

/**
 * Fallback for navigation sections whose delivery phase has not shipped yet.
 * Real routes (e.g. app/(app)/projects/page.tsx) take precedence over this
 * catch-all as soon as they exist. Unknown paths render the 404 page.
 */
type Props = { params: Promise<{ slug: string[] }> };

async function resolveSection(params: Props['params']) {
  const { slug } = await params;
  const item = findNavItem(`/${slug.join('/')}`);
  if (!item || isAvailable(item)) notFound();
  return item;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = await resolveSection(params);
  return { title: item.label };
}

export default async function PlannedSectionPage({ params }: Props) {
  const item = await resolveSection(params);
  return (
    <>
      <PageHeader title={item.label} description={item.description} />
      <Card>
        <EmptyState
          icon={CalendarClock}
          title={`${item.label} is planned for Phase ${item.phase}`}
          description="This section is part of the approved roadmap and is not available yet. Nothing here is simulated."
          action={
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard">Back to dashboard</Link>
            </Button>
          }
        />
      </Card>
    </>
  );
}
