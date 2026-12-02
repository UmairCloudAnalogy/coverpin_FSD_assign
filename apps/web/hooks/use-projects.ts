'use client';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  coverpinApi,
  type ProjectInput,
  type ProjectListParams,
  type StatusUpdateInput,
} from '@/services/coverpin.service';
import { queryKeys } from './query-keys';

export function useDashboardStats() {
  return useQuery({ queryKey: queryKeys.dashboard, queryFn: coverpinApi.dashboard });
}

export function useProjects(params: ProjectListParams) {
  return useQuery({
    queryKey: queryKeys.projects.list(params),
    queryFn: () => coverpinApi.projects(params),
    placeholderData: keepPreviousData,
  });
}

export function useProject(id: string) {
  return useQuery({
    queryKey: queryKeys.projects.detail(id),
    queryFn: () => coverpinApi.project(id),
  });
}

export function useProjectSchedule(id: string) {
  return useQuery({
    queryKey: queryKeys.projects.schedule(id),
    queryFn: () => coverpinApi.schedule(id),
  });
}

export function usePermitHistory(projectId: string, projectPermitId: string | null) {
  return useQuery({
    queryKey: queryKeys.projects.history(projectId, projectPermitId ?? ''),
    queryFn: () => coverpinApi.permitHistory(projectId, projectPermitId!),
    enabled: projectPermitId !== null,
  });
}

/** Any project mutation can change lists, details, schedules and dashboard KPIs. */
function useInvalidateProjects() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.projects.all }),
      qc.invalidateQueries({ queryKey: queryKeys.dashboard }),
    ]);
}

export function useCreateProject() {
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: (input: ProjectInput) => coverpinApi.createProject(input),
    onSuccess: invalidate,
  });
}

export function useUpdateProject(id: string) {
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: (input: ProjectInput) => coverpinApi.updateProject(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteProject() {
  const qc = useQueryClient();
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: (id: string) => coverpinApi.deleteProject(id),
    onSuccess: (_data, id) => {
      qc.removeQueries({ queryKey: queryKeys.projects.detail(id) });
      return invalidate();
    },
  });
}

export function useUpdatePermitStatus(projectId: string) {
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: ({
      projectPermitId,
      input,
    }: {
      projectPermitId: string;
      input: StatusUpdateInput;
    }) => coverpinApi.updatePermitStatus(projectId, projectPermitId, input),
    onSuccess: invalidate,
  });
}
