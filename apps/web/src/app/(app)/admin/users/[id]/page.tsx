import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { UserEditor } from '@/features/admin/user-editor';

export const metadata: Metadata = { title: 'Employee · Administration' };

type Props = { params: Promise<{ id: string }> };

export default async function AdminUserPage({ params }: Props) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <UserEditor userId={id} />;
}
