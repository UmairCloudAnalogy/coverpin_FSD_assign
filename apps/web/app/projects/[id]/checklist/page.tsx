import type { Metadata } from 'next';
import { ChecklistView } from '@/features/checklist/checklist-view';

export const metadata: Metadata = { title: 'Permit checklist' };

export default function ChecklistPage({ params }: { params: { id: string } }) {
  return <ChecklistView projectId={params.id} />;
}
