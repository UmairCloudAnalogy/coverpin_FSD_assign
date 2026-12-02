'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronLeft, Loader2, MapPin, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { ProjectDetailDto } from '@coverpin/shared';
import { useDeleteProject } from '@/hooks/use-projects';
import { PageHeader } from '@/components/page-header';
import { ProjectStatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useCan } from '@/features/auth/auth-provider';

export function ProjectHeader({ project }: { project: ProjectDetailDto }) {
  const pathname = usePathname();
  const router = useRouter();
  const remove = useDeleteProject();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const canEdit = useCan('project:update');
  const canDelete = useCan('project:delete');
  const tabs = [
    { href: `/projects/${project.id}`, label: 'Overview & schedule' },
    {
      href: `/projects/${project.id}/checklist`,
      label: `Permit checklist (${project.permits.length})`,
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/projects" className="inline-flex items-center gap-1 hover:text-foreground">
            <ChevronLeft className="h-4 w-4" /> Store projects
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-3">
            {project.projectName} <ProjectStatusBadge status={project.status} />
          </span>
        }
        description={
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5" /> {project.city.name}, {project.city.state}
          </span>
        }
        actions={
          <>
            {canEdit && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/projects/${project.id}/edit`}>
                  <Pencil /> Edit profile
                </Link>
              </Button>
            )}
            {canDelete && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmOpen(true)}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 /> Delete
              </Button>
            )}
          </>
        }
      />
      <nav className="mb-6 flex gap-1 border-b" aria-label="Project sections">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm transition-colors',
              pathname === t.href
                ? 'border-primary font-medium text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {project.projectName}?</DialogTitle>
            <DialogDescription>
              This permanently removes the project, its permit checklist and status history. This
              cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(project.id, {
                  onSuccess: () => {
                    toast.success('Project deleted');
                    router.push('/projects');
                  },
                  onError: (e) => toast.error(e.message),
                })
              }
            >
              {remove.isPending && <Loader2 className="animate-spin" />} Delete project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
