'use client';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useCreateProject } from '@/hooks/use-projects';
import { PageHeader } from '@/components/page-header';
import { localToday } from '@/lib/format';
import { ProjectForm } from './project-form';
import { useCan } from '@/features/auth/auth-provider';
import { NoPermissionState } from '@/components/states';

export function CreateProjectView() {
  const router = useRouter();
  const create = useCreateProject();
  const canCreate = useCan('project:create');
  if (!canCreate) return <NoPermissionState action="create store projects" />;

  return (
    <>
      <PageHeader
        title="New store project"
        description="Enter the store profile. The rules engine generates the permit checklist and the scheduler estimates the earliest opening date."
      />
      <ProjectForm
        submitLabel="Create project & generate checklist"
        isSubmitting={create.isPending}
        submitError={create.error}
        defaultValues={{
          projectName: '',
          cityId: '',
          areaSqFt: 1500,
          seatingCapacity: 30,
          servesFood: true,
          servesAlcohol: false,
          hasSignage: true,
          projectStartDate: localToday(),
          plannedOpeningDate: '',
        }}
        onSubmit={(input) =>
          create.mutate(input, {
            onSuccess: (project) => {
              toast.success(`${project.projectName} created`, {
                description: `${project.permits.length} permits generated`,
              });
              router.push(`/projects/${project.id}/checklist`);
            },
          })
        }
      />
    </>
  );
}
