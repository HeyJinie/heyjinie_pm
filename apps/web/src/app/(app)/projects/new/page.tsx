import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { ProjectCreateForm } from '@/features/projects/project-create';

export const metadata: Metadata = { title: 'New project' };

export default function NewProjectPage() {
  return (
    <>
      <PageHeader title="New project" description="Set the key, owner, manager and dates." />
      <ProjectCreateForm />
    </>
  );
}
