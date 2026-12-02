import type { PermitStatus } from './permit-status';
import type { ConditionNode, StoreProfile } from './rules';

/** Uniform success envelope returned by every API endpoint. */
export interface ApiResponse<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiErrorBody {
  success: false;
  error: {
    statusCode: number;
    code: string;
    message: string;
    details?: unknown;
    path: string;
    timestamp: string;
  };
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface CityDto {
  id: string;
  name: string;
  code: string;
  state: string;
  isActive: boolean;
}

export interface PermitDto {
  id: string;
  name: string;
  code: string;
  description: string | null;
  issuingAuthority: string;
  category: string;
  isActive: boolean;
}

export interface RuleDto {
  id: string;
  permit: Pick<PermitDto, 'id' | 'code' | 'name'>;
  city: Pick<CityDto, 'id' | 'code' | 'name'> | null;
  conditions: ConditionNode | Record<string, never> | null;
  leadTimeDays: number;
  ruleVersion: number;
  isActive: boolean;
  prerequisites: string[];
}

export interface ApplicablePermitDto {
  permitId: string;
  ruleId: string;
  ruleVersion: number;
  code: string;
  name: string;
  category: string;
  authority: string;
  leadTimeDays: number;
  prerequisites: string[];
  scope: 'SHARED' | 'CITY';
  conditions: ConditionNode | Record<string, never> | null;
}

export interface EvaluationResultDto {
  city: string;
  totalPermits: number;
  permits: ApplicablePermitDto[];
  /** Permit codes in a valid processing (topological) order. */
  processingOrder: string[];
  /** Groups of permits that can be processed in parallel, in dependency order. */
  parallelLevels: string[][];
  /** Active rules that were considered but do not apply, with the reason. */
  notApplicable: Array<{ code: string; name: string; reason: string }>;
}

export type ProjectStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'BLOCKED' | 'READY_TO_OPEN';

export interface ProjectPermitDto {
  id: string;
  permitId: string;
  permitRuleId: string;
  code: string;
  name: string;
  category: string;
  issuingAuthority: string;
  leadTimeDays: number;
  ruleVersion: number;
  prerequisites: string[];
  status: PermitStatus;
  filedAt: string | null;
  approvedAt: string | null;
  estimatedCompletionDate: string | null;
  notes: string | null;
  updatedAt: string;
}

export interface PermitProgressDto {
  total: number;
  notStarted: number;
  filed: number;
  approved: number;
  rejected: number;
  percentComplete: number;
}

export interface ProjectSummaryDto {
  id: string;
  projectName: string;
  city: Pick<CityDto, 'id' | 'code' | 'name' | 'state'>;
  status: ProjectStatus;
  projectStartDate: string;
  plannedOpeningDate: string | null;
  estimatedOpeningDate: string | null;
  progress: PermitProgressDto;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetailDto extends ProjectSummaryDto {
  profile: StoreProfile;
  permits: ProjectPermitDto[];
  /** Present on PUT responses: how the checklist changed after re-evaluation. */
  checklistChanges?: { added: string[]; removed: string[]; refreshed: string[] };
}

export interface StatusHistoryDto {
  id: string;
  previousStatus: PermitStatus | null;
  newStatus: PermitStatus;
  remarks: string | null;
  changedAt: string;
  /** Who made the change (null for system-generated entries). */
  changedBy: { id: string; fullName: string } | null;
}

export type ScheduleOutcome = 'SCHEDULED' | 'COMPLETE' | 'BLOCKED';

export type PermitScheduleState = 'COMPLETED' | 'IN_PROGRESS' | 'SCHEDULED' | 'OVERDUE' | 'BLOCKED';

export interface PermitScheduleDto {
  code: string;
  name: string;
  projectPermitId: string;
  status: PermitStatus;
  state: PermitScheduleState;
  leadTimeDays: number;
  prerequisites: string[];
  /** ISO calendar dates (YYYY-MM-DD). Null when blocked/indeterminate. */
  earliestStartDate: string | null;
  estimatedCompletionDate: string | null;
  remainingDays: number | null;
  slackDays: number | null;
  isCritical: boolean;
  blockedBy: string[];
}

export interface ScheduleResultDto {
  outcome: ScheduleOutcome;
  projectStartDate: string;
  asOfDate: string;
  estimatedOpeningDate: string | null;
  totalDurationDays: number | null;
  criticalPath: string[];
  permits: PermitScheduleDto[];
  blockedPermits: Array<{ code: string; reason: string; blockedBy: string[] }>;
  unresolvedDependencies: Array<{ code: string; waitingOn: string[] }>;
  /** Only when outcome = BLOCKED: what-if estimate if rejected permits are resubmitted today. */
  resubmissionProjection: {
    estimatedOpeningDate: string;
    criticalPath: string[];
    assumption: string;
  } | null;
  warnings: string[];
  assumptions: string[];
}

export interface DashboardStatsDto {
  totalProjects: number;
  projectsInProgress: number;
  projectsBlocked: number;
  projectsReadyToOpen: number;
  permits: {
    approved: number;
    pending: number;
    rejected: number;
    notStarted: number;
    filed: number;
  };
  upcomingOpenings: Array<{
    projectId: string;
    projectName: string;
    city: string;
    estimatedOpeningDate: string;
  }>;
  recentProjects: ProjectSummaryDto[];
}
