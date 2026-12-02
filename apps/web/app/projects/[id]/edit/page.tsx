import type { Metadata } from 'next';
import { EditProjectView } from '@/features/projects/edit-project-view';

export const metadata: Metadata = { title: 'Edit store project' };

export default function EditProjectPage({ params }: { params: { id: string } }) {
  return <EditProjectView projectId={params.id} />;
}
