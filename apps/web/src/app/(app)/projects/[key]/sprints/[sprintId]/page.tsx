import { SprintDetailView } from '@/features/scrum/sprint-detail';

type Props = { params: Promise<{ sprintId: string }> };

export default async function ProjectSprintDetailPage({ params }: Props) {
  const { sprintId } = await params;
  return <SprintDetailView sprintId={sprintId} />;
}
