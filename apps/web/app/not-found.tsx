import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/states';

export default function NotFound() {
  return (
    <EmptyState
      title="Page not found"
      description="The page you are looking for does not exist."
      action={
        <Button asChild>
          <Link href="/">Back to dashboard</Link>
        </Button>
      }
    />
  );
}
