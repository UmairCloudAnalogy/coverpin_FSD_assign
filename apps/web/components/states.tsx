import Link from 'next/link';
import { AlertTriangle, Inbox, Lock, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/services/api-client';

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-card px-6 py-12 text-center">
      <Inbox className="mb-3 h-8 w-8 text-muted-foreground" aria-hidden />
      <p className="font-medium">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title = 'Something went wrong',
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  const message =
    error instanceof ApiError
      ? error.messages.join(' ')
      : error instanceof Error
        ? error.message
        : 'Unexpected error';
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-lg border border-red-200 bg-red-50 px-6 py-10 text-center"
    >
      <AlertTriangle className="mb-3 h-8 w-8 text-red-600" aria-hidden />
      <p className="font-medium text-red-900">{title}</p>
      <p className="mt-1 max-w-md text-sm text-red-800">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw /> Try again
        </Button>
      )}
    </div>
  );
}

export function NoPermissionState({ action }: { action: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border bg-card px-6 py-12 text-center">
      <Lock className="mb-3 h-8 w-8 text-muted-foreground" aria-hidden />
      <p className="font-medium">You don&apos;t have permission to {action}</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        Ask an administrator if your role should include this access.
      </p>
      <Button asChild variant="outline" size="sm" className="mt-4">
        <Link href="/">Back to dashboard</Link>
      </Button>
    </div>
  );
}
