import { Injectable } from '@nestjs/common';
import type { DashboardStatsDto } from '@coverpin/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { ClockService } from '../../common/clock/clock.service';
import { ProjectScheduleService } from '../scheduler/project-schedule.service';
import { projectInclude } from '../projects/project.include';
import { toProjectSummary } from '../projects/project.mapper';

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schedules: ProjectScheduleService,
    private readonly clock: ClockService,
  ) {}

  /**
   * Portfolio statistics. Permit counts are aggregated in SQL; opening dates
   * are computed with the same scheduler used everywhere else (adequate for an
   * internal portfolio of hundreds of projects - see README for scaling notes).
   */
  async stats(): Promise<DashboardStatsDto> {
    const today = this.clock.today();
    const [projects, permitCounts] = await Promise.all([
      this.prisma.storeProject.findMany({
        include: projectInclude,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.projectPermit.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    const count = (s: string) => permitCounts.find((c) => c.status === s)?._count._all ?? 0;
    const summaries = projects.map((p) => toProjectSummary(p, this.schedules.calculate(p)));

    return {
      totalProjects: summaries.length,
      projectsInProgress: summaries.filter(
        (s) => s.status === 'IN_PROGRESS' || s.status === 'NOT_STARTED',
      ).length,
      projectsBlocked: summaries.filter((s) => s.status === 'BLOCKED').length,
      projectsReadyToOpen: summaries.filter((s) => s.status === 'READY_TO_OPEN').length,
      permits: {
        approved: count('APPROVED'),
        rejected: count('REJECTED'),
        notStarted: count('NOT_STARTED'),
        filed: count('FILED'),
        pending: count('NOT_STARTED') + count('FILED'),
      },
      upcomingOpenings: summaries
        .filter(
          (s) =>
            s.status !== 'READY_TO_OPEN' &&
            s.estimatedOpeningDate &&
            s.estimatedOpeningDate >= today,
        )
        .sort((a, b) => a.estimatedOpeningDate!.localeCompare(b.estimatedOpeningDate!))
        .slice(0, 5)
        .map((s) => ({
          projectId: s.id,
          projectName: s.projectName,
          city: s.city.name,
          estimatedOpeningDate: s.estimatedOpeningDate!,
        })),
      recentProjects: summaries.slice(0, 5),
    };
  }
}
