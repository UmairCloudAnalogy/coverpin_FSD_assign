import type {
  PermitProgressDto,
  PermitScheduleDto,
  ProjectDetailDto,
  ProjectPermitDto,
  ProjectStatus,
  ProjectSummaryDto,
  ScheduleResultDto,
} from '@coverpin/shared';
import { dateToIso } from '../../common/utils/calendar-date';
import type { ProjectPermitWithPermit, ProjectWithRelations } from './project.include';

export function computeProgress(permits: ReadonlyArray<{ status: string }>): PermitProgressDto {
  const count = (s: string) => permits.filter((p) => p.status === s).length;
  const total = permits.length;
  const approved = count('APPROVED');
  return {
    total,
    notStarted: count('NOT_STARTED'),
    filed: count('FILED'),
    approved,
    rejected: count('REJECTED'),
    percentComplete: total === 0 ? 100 : Math.round((approved / total) * 100),
  };
}

export function deriveProjectStatus(progress: PermitProgressDto): ProjectStatus {
  if (progress.rejected > 0) return 'BLOCKED';
  if (progress.approved === progress.total) return 'READY_TO_OPEN';
  if (progress.notStarted === progress.total) return 'NOT_STARTED';
  return 'IN_PROGRESS';
}

export function toProjectPermitDto(
  pp: ProjectPermitWithPermit,
  schedule?: PermitScheduleDto,
): ProjectPermitDto {
  return {
    id: pp.id,
    permitId: pp.permitId,
    permitRuleId: pp.permitRuleId,
    code: pp.permit.code,
    name: pp.permit.name,
    category: pp.permit.category,
    issuingAuthority: pp.issuingAuthority,
    leadTimeDays: pp.leadTimeDays,
    ruleVersion: pp.ruleVersion,
    prerequisites: pp.prerequisiteCodes,
    status: pp.status,
    filedAt: pp.filedAt ? dateToIso(pp.filedAt) : null,
    approvedAt: pp.approvedAt ? dateToIso(pp.approvedAt) : null,
    // Live value from the scheduler; falls back to the persisted snapshot.
    estimatedCompletionDate:
      schedule !== undefined
        ? schedule.estimatedCompletionDate
        : pp.estimatedCompletionDate
          ? dateToIso(pp.estimatedCompletionDate)
          : null,
    notes: pp.notes,
    updatedAt: pp.updatedAt.toISOString(),
  };
}

/** Permits in dependency (processing) order as produced by the scheduler. */
export function orderedPermitDtos(
  project: ProjectWithRelations,
  schedule: ScheduleResultDto,
): ProjectPermitDto[] {
  const byId = new Map(project.permits.map((pp) => [pp.id, pp]));
  return schedule.permits.map((s) => toProjectPermitDto(byId.get(s.projectPermitId)!, s));
}

export function toProjectSummary(
  project: ProjectWithRelations,
  schedule: ScheduleResultDto,
): ProjectSummaryDto {
  const progress = computeProgress(project.permits);
  return {
    id: project.id,
    projectName: project.projectName,
    city: {
      id: project.city.id,
      code: project.city.code,
      name: project.city.name,
      state: project.city.state,
    },
    status: deriveProjectStatus(progress),
    projectStartDate: dateToIso(project.projectStartDate),
    plannedOpeningDate: project.plannedOpeningDate ? dateToIso(project.plannedOpeningDate) : null,
    estimatedOpeningDate: schedule.estimatedOpeningDate,
    progress,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

export function toProjectDetail(
  project: ProjectWithRelations,
  schedule: ScheduleResultDto,
): ProjectDetailDto {
  return {
    ...toProjectSummary(project, schedule),
    profile: {
      city: project.city.code,
      areaSqFt: project.areaSqFt,
      seatingCapacity: project.seatingCapacity,
      servesFood: project.servesFood,
      servesAlcohol: project.servesAlcohol,
      hasSignage: project.hasSignage,
    },
    permits: orderedPermitDtos(project, schedule),
  };
}
