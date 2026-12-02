import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { ScheduleResultDto } from '@coverpin/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { ClockService } from '../../common/clock/clock.service';
import { EntityNotFoundError } from '../../common/errors/domain.error';
import { dateToIso, isoToDbDate } from '../../common/utils/calendar-date';
import { projectInclude, ProjectWithRelations } from '../projects/project.include';
import { ScheduleCalculator, ScheduleInput } from './schedule-calculator';

/** Adapts persisted projects to the pure ScheduleCalculator. */
@Injectable()
export class ProjectScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calculator: ScheduleCalculator,
    private readonly clock: ClockService,
  ) {}

  toInput(project: ProjectWithRelations): ScheduleInput {
    return {
      projectStartDate: dateToIso(project.projectStartDate),
      plannedOpeningDate: project.plannedOpeningDate ? dateToIso(project.plannedOpeningDate) : null,
      asOfDate: this.clock.today(),
      permits: project.permits.map((pp) => ({
        projectPermitId: pp.id,
        code: pp.permit.code,
        name: pp.permit.name,
        status: pp.status,
        leadTimeDays: pp.leadTimeDays,
        prerequisites: pp.prerequisiteCodes,
        filedAt: pp.filedAt ? dateToIso(pp.filedAt) : null,
        approvedAt: pp.approvedAt ? dateToIso(pp.approvedAt) : null,
      })),
    };
  }

  calculate(project: ProjectWithRelations): ScheduleResultDto {
    return this.calculator.calculate(this.toInput(project));
  }

  async getSchedule(projectId: string): Promise<ScheduleResultDto> {
    const project = await this.prisma.storeProject.findUnique({
      where: { id: projectId },
      include: projectInclude,
    });
    if (!project) throw new EntityNotFoundError('Store project', projectId);
    return this.calculate(project);
  }

  /**
   * Recalculates the schedule inside the caller's transaction and persists each
   * permit's estimated completion date (snapshot for reporting / querying).
   */
  async persistEstimates(
    tx: Prisma.TransactionClient,
    projectId: string,
  ): Promise<ScheduleResultDto> {
    const project = await tx.storeProject.findUniqueOrThrow({
      where: { id: projectId },
      include: projectInclude,
    });
    const schedule = this.calculate(project);
    const current = new Map(
      project.permits.map((pp) => [
        pp.id,
        pp.estimatedCompletionDate ? dateToIso(pp.estimatedCompletionDate) : null,
      ]),
    );
    for (const item of schedule.permits) {
      if (current.get(item.projectPermitId) === item.estimatedCompletionDate) continue;
      await tx.projectPermit.update({
        where: { id: item.projectPermitId },
        data: {
          estimatedCompletionDate: item.estimatedCompletionDate
            ? isoToDbDate(item.estimatedCompletionDate)
            : null,
        },
      });
    }
    return schedule;
  }
}
