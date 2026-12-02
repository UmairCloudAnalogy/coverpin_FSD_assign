import type { Metadata } from 'next';
import { RulesView } from '@/features/rules/rules-view';

export const metadata: Metadata = { title: 'Permit rules' };

export default function RulesPage() {
  return <RulesView />;
}
