import type { Metadata } from 'next';
import { ProjectsListView } from '@/features/projects/projects-list-view';

export const metadata: Metadata = { title: 'Store projects' };

export default function ProjectsPage() {
  return <ProjectsListView />;
}
