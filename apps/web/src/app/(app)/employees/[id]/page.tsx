import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EmployeeProfile } from '@/features/people/employee-profile';

export const metadata: Metadata = { title: 'Employee' };

type Props = { params: Promise<{ id: string }> };

export default async function EmployeePage({ params }: Props) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <EmployeeProfile userId={id} />;
}
