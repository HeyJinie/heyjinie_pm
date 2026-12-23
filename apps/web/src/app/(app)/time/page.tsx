import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { TimeView } from '@/features/time/time-view';

export const metadata: Metadata = { title: 'Time Tracking' };

export default function TimePage() {
  return (
    <>
      <PageHeader title="Time Tracking" description="Timers, worklogs and timesheets." />
      <TimeView />
    </>
  );
}
