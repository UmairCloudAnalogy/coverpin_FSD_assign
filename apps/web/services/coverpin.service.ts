import type {
  AuthUserDto,
  LoginResponseDto,
  CityDto,
  DashboardStatsDto,
  EvaluationResultDto,
  PermitStatus,
  ProjectDetailDto,
  ProjectPermitDto,
  ProjectSummaryDto,
  RuleDto,
  ScheduleResultDto,
  StatusHistoryDto,
  StoreProfile,
} from '@coverpin/shared';
import { apiRequest, toQueryString } from './api-client';

export interface ProjectInput {
  projectName: string;
  cityId: string;
  areaSqFt: number;
  seatingCapacity: number;
  servesFood: boolean;
  servesAlcohol: boolean;
  hasSignage: boolean;
  projectStartDate: string;
  plannedOpeningDate?: string | null;
}

export interface StatusUpdateInput {
  status: PermitStatus;
  effectiveDate?: string;
  remarks?: string;
  notes?: string;
}

export interface ProjectListParams {
  page?: number;
  pageSize?: number;
  search?: string;
  cityId?: string;
}

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

/** Thin, typed wrappers around the REST API. No UI concerns here. */
export const coverpinApi = {
  login: (email: string, password: string) =>
    apiRequest<LoginResponseDto>('/auth/login', {
      method: 'POST',
      ...json({ email, password }),
    }).then((r) => r.data),
  me: () => apiRequest<AuthUserDto>('/auth/me').then((r) => r.data),

  cities: () => apiRequest<CityDto[]>('/cities').then((r) => r.data),
  rules: (cityCode?: string) =>
    apiRequest<RuleDto[]>(`/rules${toQueryString({ cityCode })}`).then((r) => r.data),
  evaluate: (profile: StoreProfile) =>
    apiRequest<EvaluationResultDto>('/rules/evaluate', { method: 'POST', ...json(profile) }).then(
      (r) => r.data,
    ),

  dashboard: () => apiRequest<DashboardStatsDto>('/dashboard/stats').then((r) => r.data),

  projects: (params: ProjectListParams) =>
    apiRequest<ProjectSummaryDto[]>(`/projects${toQueryString({ ...params })}`),
  project: (id: string) => apiRequest<ProjectDetailDto>(`/projects/${id}`).then((r) => r.data),
  createProject: (input: ProjectInput) =>
    apiRequest<ProjectDetailDto>('/projects', { method: 'POST', ...json(input) }).then(
      (r) => r.data,
    ),
  updateProject: (id: string, input: ProjectInput) =>
    apiRequest<ProjectDetailDto>(`/projects/${id}`, { method: 'PUT', ...json(input) }).then(
      (r) => r.data,
    ),
  deleteProject: (id: string) =>
    apiRequest<void>(`/projects/${id}`, { method: 'DELETE' }).then(() => undefined),

  schedule: (id: string) =>
    apiRequest<ScheduleResultDto>(`/projects/${id}/schedule`).then((r) => r.data),
  updatePermitStatus: (projectId: string, projectPermitId: string, input: StatusUpdateInput) =>
    apiRequest<ProjectPermitDto>(`/projects/${projectId}/permits/${projectPermitId}/status`, {
      method: 'PATCH',
      ...json(input),
    }).then((r) => r.data),
  permitHistory: (projectId: string, projectPermitId: string) =>
    apiRequest<StatusHistoryDto[]>(
      `/projects/${projectId}/permits/${projectPermitId}/history`,
    ).then((r) => r.data),
};
