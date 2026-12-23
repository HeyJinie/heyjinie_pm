import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { ProjectList } from '@/features/projects/project-list';

export const metadata: Metadata = { title: 'Projects' };

export default function ProjectsPage() {
  return (
    <>
      <PageHeader
        title="Projects"
        description="Create projects, manage members and track delivery."
      />
      <ProjectList />
    </>
  );
}
