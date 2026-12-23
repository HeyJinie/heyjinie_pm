import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { ProfileView } from '@/features/profile/profile-view';

export const metadata: Metadata = { title: 'My profile' };

export default function ProfilePage() {
  return (
    <>
      <PageHeader title="My profile" description="Your photo, working hours, skills and devices." />
      <ProfileView />
    </>
  );
}
