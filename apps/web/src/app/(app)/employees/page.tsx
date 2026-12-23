import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { EmployeeDirectory } from '@/features/people/employee-directory';

export const metadata: Metadata = { title: 'Employees' };

export default function EmployeesPage() {
  return (
    <>
      <PageHeader
        title="Employees"
        description="Find colleagues by name, department or designation."
      />
      <EmployeeDirectory />
    </>
  );
}
