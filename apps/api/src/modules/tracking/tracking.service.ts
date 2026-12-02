import { Injectable, Logger } from '@nestjs/common';
import type { ProjectPermitDto, StatusHistoryDto } from '@coverpin/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { ClockService } from '../../common/clock/clock.service';
import { BusinessRuleViolationError, EntityNotFoundError } from '../../common/errors/domain.error';
import { dateToIso, isoToDbDate } from '../../common/utils/calendar-date';
import { ProjectScheduleService } from '../scheduler/project-schedule.service';
import { projectInclude } from '../projects/project.include';
import { orderedPermitDtos, toProjectPermitDto } from '../projects/project.mapper';
import { UpdatePermitStatusDto } from './dto/update-permit-status.dto';
import { applyStatusChange } from './status-transition';

const iso = (d: Date | null) => (d ? dateToIso(d) : null);

@Injectable()
export class TrackingService {
  private readonly logger = new Logger(TrackingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly schedules: ProjectScheduleService,
    private readonly clock: ClockService,
  ) {}

  async listPermits(projectId: string): Promise<ProjectPermitDto[]> {
    const project = await this.prisma.storeProject.findUnique({
      where: { id: projectId },
      include: projectInclude,
    });
    if (!project) throw new EntityNotFoundError('Store project', projectId);
    return orderedPermitDtos(project, this.schedules.calculate(project));
  }

  /**
   * Validates and applies a status change, writes an audit history row and
   * refreshes persisted estimates - atomically. Uses optimistic concurrency
   * (status + updatedAt guard) so two simultaneous edits cannot both win.
   */
  async updateStatus(
    projectId: string,
    projectPermitId: string,
    dto: UpdatePermitStatusDto,
    changedById: string | null = null,
  ): Promise<ProjectPermitDto> {
    const today = this.clock.today();
    await this.prisma.$transaction(async (tx) => {
      const project = await tx.storeProject.findUnique({
        where: { id: projectId },
        include: projectInclude,
      });
      if (!project) throw new EntityNotFoundError('Store project', projectId);
      const target = project.permits.find((pp) => pp.id === projectPermitId);
      if (!target) throw new EntityNotFoundError('Project permit', projectPermitId);

      const byCode = new Map(project.permits.map((pp) => [pp.permit.code, pp]));
      const next = applyStatusChange({
        code: target.permit.code,
        current: {
          status: target.status,
          filedAt: iso(target.filedAt),
          approvedAt: iso(target.approvedAt),
        },
        target: dto.status,
        effectiveDate: dto.effectiveDate ?? today,
        today,
        remarks: dto.remarks,
        prerequisites: target.prerequisiteCodes.map((code) => {
          const pre = byCode.get(code);
          return {
            code,
            status: pre?.status ?? 'NOT_STARTED',
            approvedAt: iso(pre?.approvedAt ?? null),
          };
        }),
      });

      const { count } = await tx.projectPermit.updateMany({
        where: { id: target.id, status: target.status, updatedAt: target.updatedAt },
        data: {
          status: next.status,
          filedAt: next.filedAt ? isoToDbDate(next.filedAt) : null,
          approvedAt: next.approvedAt ? isoToDbDate(next.approvedAt) : null,
          ...(dto.notes !== undefined && { notes: dto.notes }),
        },
      });
      if (count !== 1) {
        throw new BusinessRuleViolationError(
          'CONCURRENT_MODIFICATION',
          `${target.permit.code} was modified by someone else. Reload and try again.`,
        );
      }
      await tx.permitStatusHistory.create({
        data: {
          projectPermitId: target.id,
          previousStatus: target.status,
          newStatus: next.status,
          remarks: dto.remarks?.trim() || null,
          changedById,
        },
      });
      await this.schedules.persistEstimates(tx, projectId);
      this.logger.log(
        `Project ${projectId}: ${target.permit.code} ${target.status} -> ${next.status}`,
      );
    });

    const updated = await this.prisma.projectPermit.findUniqueOrThrow({
      where: { id: projectPermitId },
      include: { permit: true },
    });
    return toProjectPermitDto(updated);
  }

  async history(projectId: string, projectPermitId: string): Promise<StatusHistoryDto[]> {
    const pp = await this.prisma.projectPermit.findFirst({
      where: { id: projectPermitId, projectId },
    });
    if (!pp) throw new EntityNotFoundError('Project permit', projectPermitId);
    const rows = await this.prisma.permitStatusHistory.findMany({
      where: { projectPermitId },
      include: { changedBy: { select: { id: true, fullName: true } } },
      orderBy: { changedAt: 'desc' },
    });
    return rows.map((h) => ({
      id: h.id,
      previousStatus: h.previousStatus,
      newStatus: h.newStatus,
      remarks: h.remarks,
      changedAt: h.changedAt.toISOString(),
      changedBy: h.changedBy,
    }));
  }
}
