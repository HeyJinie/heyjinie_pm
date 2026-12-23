import { ProjectDetailView } from '@/features/projects/project-detail';

type Props = { params: Promise<{ key: string }> };

export default async function ProjectTemplatesPage({ params }: Props) {
  const { key } = await params;
  return <ProjectDetailView projectKey={key} tab="templates" />;
}
