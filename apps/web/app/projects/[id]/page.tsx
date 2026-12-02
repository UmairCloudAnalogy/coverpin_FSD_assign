import type { Metadata } from 'next';
import { ProjectDetailView } from '@/features/projects/project-detail-view';

export const metadata: Metadata = { title: 'Store project' };

export default function ProjectPage({ params }: { params: { id: string } }) {
  return <ProjectDetailView projectId={params.id} />;
}
