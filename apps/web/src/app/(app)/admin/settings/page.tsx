import type { Metadata } from 'next';
import { OrganizationSettingsView } from '@/features/admin/organization-settings';

export const metadata: Metadata = { title: 'Organization · Administration' };

export default function AdminSettingsPage() {
  return <OrganizationSettingsView />;
}
