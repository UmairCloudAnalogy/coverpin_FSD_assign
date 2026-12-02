'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { toast } from 'sonner';
import { useProject, useUpdateProject } from '@/hooks/use-projects';
import { PageHeader } from '@/components/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, NoPermissionState } from '@/components/states';
import { useCan } from '@/features/auth/auth-provider';
import { ProjectForm } from './project-form';

export function EditProjectView({ projectId }: { projectId: string }) {
  const router = useRouter();
  const project = useProject(projectId);
  const update = useUpdateProject(projectId);
  const canEdit = useCan('project:update');

  if (!canEdit) return <NoPermissionState action="edit store projects" />;
  if (project.error) return <ErrorState error={project.error} onRetry={() => project.refetch()} />;
  if (!project.data) return <Skeleton className="h-96" />;
  const p = project.data;

  return (
    <>
      <PageHeader
        eyebrow={
          <Link
            href={`/projects/${p.id}`}
            className="inline-flex items-center gap-1 hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" /> {p.projectName}
          </Link>
        }
        title="Edit store profile"
        description="Changing the profile re-evaluates the checklist. Permits with progress are never removed silently."
      />
      <ProjectForm
        submitLabel="Save & re-evaluate checklist"
        isSubmitting={update.isPending}
        submitError={update.error}
        defaultValues={{
          projectName: p.projectName,
          cityId: p.city.id,
          areaSqFt: p.profile.areaSqFt,
          seatingCapacity: p.profile.seatingCapacity,
          servesFood: p.profile.servesFood,
          servesAlcohol: p.profile.servesAlcohol,
          hasSignage: p.profile.hasSignage,
          projectStartDate: p.projectStartDate,
          plannedOpeningDate: p.plannedOpeningDate ?? '',
        }}
        onSubmit={(input) =>
          update.mutate(input, {
            onSuccess: (updated) => {
              const c = updated.checklistChanges;
              const parts = [
                c?.added.length ? `added ${c.added.length}` : '',
                c?.removed.length ? `removed ${c.removed.length}` : '',
              ].filter(Boolean);
              toast.success('Project updated', {
                description: parts.length
                  ? `Checklist ${parts.join(', ')} permit(s)`
                  : 'Checklist unchanged',
              });
              router.push(`/projects/${projectId}`);
            },
          })
        }
      />
    </>
  );
}
