import { Injectable, Logger } from '@nestjs/common';
import type { City, Prisma } from '@prisma/client';
import type { ProjectDetailDto, ProjectSummaryDto, StoreProfile } from '@coverpin/shared';
import { PrismaService } from '../../prisma/prisma.service';
import {
  BusinessRuleViolationError,
  DomainValidationError,
  EntityNotFoundError,
} from '../../common/errors/domain.error';
import { Paginated } from '../../common/dto/pagination.dto';
import { isoToDbDate } from '../../common/utils/calendar-date';
import { RulesService } from '../rules/rules.service';
import type { ApplicableRule } from '../rules-engine/rules-engine';
import { DependencyGraph } from '../rules-engine/dependency-graph';
import { ProjectScheduleService } from '../scheduler/project-schedule.service';
import { CreateProjectDto, UpdateProjectDto } from './dto/create-project.dto';
import { ListProjectsQueryDto } from './dto/list-projects.query';
import { projectInclude } from './project.include';
import { toProjectDetail, toProjectSummary } from './project.mapper';

type Attributes = Omit<StoreProfile, 'city'>;

/** Immutable rule snapshot copied onto each ProjectPermit. */
const snapshotOf = (rule: ApplicableRule) => ({
  permitRuleId: rule.ruleId,
  issuingAuthority: rule.issuingAuthority,
  leadTimeDays: rule.leadTimeDays,
  ruleVersion: rule.ruleVersion,
  prerequisiteCodes: rule.prerequisites,
});

@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rules: RulesService,
    private readonly schedules: ProjectScheduleService,
  ) {}

  /**
   * Validates the profile, evaluates rules, creates the project and its permit
   * checklist and persists initial estimates - all in one transaction so a
   * failure (e.g. invalid rule configuration) never leaves a partial project.
   */
  async create(
    dto: CreateProjectDto,
    createdById: string | null = null,
  ): Promise<ProjectDetailDto> {
    const id = await this.prisma.$transaction(async (tx) => {
      const city = await this.getActiveCity(tx, dto.cityId);
      const evaluation = await this.rules.evaluateForCity(city, attributesOf(dto), tx);

      const project = await tx.storeProject.create({
        data: {
          ...this.projectData(dto),
          createdById,
          permits: {
            create: evaluation.applicable.map((rule) => ({
              permitId: rule.permitId,
              ...snapshotOf(rule),
            })),
          },
        },
        include: { permits: true },
      });
      await this.recordGenerated(tx, project.permits, evaluation.applicable, 'Generated from');
      await this.schedules.persistEstimates(tx, project.id);

      this.logger.log(
        `Created project ${project.id} (${city.code}) with ${evaluation.applicable.length} permits: ${evaluation.processingOrder.join(', ')}`,
      );
      return project.id;
    });
    return this.findOne(id);
  }

  async findAll(query: ListProjectsQueryDto): Promise<Paginated<ProjectSummaryDto>> {
    const where: Prisma.StoreProjectWhereInput = {
      ...(query.cityId && { cityId: query.cityId }),
      ...(query.search && { projectName: { contains: query.search, mode: 'insensitive' } }),
    };
    const [projects, total] = await this.prisma.$transaction([
      this.prisma.storeProject.findMany({
        where,
        include: projectInclude,
        orderBy: { createdAt: 'desc' },
        skip: query.skip,
        take: query.pageSize,
      }),
      this.prisma.storeProject.count({ where }),
    ]);
    return Paginated.of(
      projects.map((p) => toProjectSummary(p, this.schedules.calculate(p))),
      total,
      query,
    );
  }

  async findOne(id: string): Promise<ProjectDetailDto> {
    const project = await this.prisma.storeProject.findUnique({
      where: { id },
      include: projectInclude,
    });
    if (!project) throw new EntityNotFoundError('Store project', id);
    return toProjectDetail(project, this.schedules.calculate(project));
  }

  /**
   * Replaces the project profile and re-evaluates the checklist:
   *  - permits no longer applicable are removed, unless work has started on
   *    them (409 - the user must reset them first, nothing is silently lost);
   *  - newly applicable permits are added with the current rule version;
   *  - untouched NOT_STARTED permits are refreshed to the current rule;
   *  - permits with progress keep their original rule snapshot.
   */
  async update(id: string, dto: UpdateProjectDto): Promise<ProjectDetailDto> {
    const changes = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.storeProject.findUnique({ where: { id }, include: projectInclude });
      if (!existing) throw new EntityNotFoundError('Store project', id);
      const city =
        dto.cityId === existing.cityId ? existing.city : await this.getActiveCity(tx, dto.cityId);

      const evaluation = await this.rules.evaluateForCity(city, attributesOf(dto), tx);
      const applicable = new Map(evaluation.applicable.map((r) => [r.permitCode, r]));
      const current = new Map(existing.permits.map((pp) => [pp.permit.code, pp]));

      const removed = existing.permits.filter((pp) => !applicable.has(pp.permit.code));
      const blocking = removed.filter((pp) => pp.status !== 'NOT_STARTED');
      if (blocking.length) {
        throw new BusinessRuleViolationError(
          'CHECKLIST_CONFLICT',
          `This change would remove permits that already have progress: ${blocking
            .map((pp) => `${pp.permit.code} (${pp.status})`)
            .join(', ')}. Reset them to NOT_STARTED first.`,
          { permits: blocking.map((pp) => ({ code: pp.permit.code, status: pp.status })) },
        );
      }

      const added = evaluation.applicable.filter((r) => !current.has(r.permitCode));
      const refreshed = existing.permits.filter((pp) => {
        const rule = applicable.get(pp.permit.code);
        return rule && pp.status === 'NOT_STARTED' && rule.ruleId !== pp.permitRuleId;
      });

      if (removed.length)
        await tx.projectPermit.deleteMany({ where: { id: { in: removed.map((pp) => pp.id) } } });
      for (const pp of refreshed) {
        await tx.projectPermit.update({
          where: { id: pp.id },
          data: snapshotOf(applicable.get(pp.permit.code)!),
        });
      }
      const created = await Promise.all(
        added.map((rule) =>
          tx.projectPermit.create({
            data: { projectId: id, permitId: rule.permitId, ...snapshotOf(rule) },
          }),
        ),
      );
      await this.recordGenerated(tx, created, added, 'Added after profile update from');
      await tx.storeProject.update({ where: { id }, data: this.projectData(dto) });

      // Kept permits retain their snapshot prerequisites - make sure the merged checklist is still a valid DAG.
      const final = await tx.projectPermit.findMany({
        where: { projectId: id },
        include: { permit: true },
      });
      DependencyGraph.validated(
        final.map((pp) => ({ code: pp.permit.code, prerequisites: pp.prerequisiteCodes })),
      );

      await this.schedules.persistEstimates(tx, id);
      return {
        added: added.map((r) => r.permitCode),
        removed: removed.map((pp) => pp.permit.code),
        refreshed: refreshed.map((pp) => pp.permit.code),
      };
    });
    this.logger.log(`Updated project ${id}: ${JSON.stringify(changes)}`);
    return { ...(await this.findOne(id)), checklistChanges: changes };
  }

  async remove(id: string): Promise<void> {
    const { count } = await this.prisma.storeProject.deleteMany({ where: { id } });
    if (count === 0) throw new EntityNotFoundError('Store project', id);
    this.logger.log(`Deleted project ${id}`);
  }

  private async getActiveCity(tx: Prisma.TransactionClient, cityId: string): Promise<City> {
    const city = await tx.city.findUnique({ where: { id: cityId } });
    if (!city) throw new EntityNotFoundError('City', cityId);
    if (!city.isActive)
      throw new DomainValidationError(`City '${city.name}' is not currently supported`);
    return city;
  }

  private projectData(dto: CreateProjectDto) {
    return {
      projectName: dto.projectName,
      cityId: dto.cityId,
      ...attributesOf(dto),
      projectStartDate: isoToDbDate(dto.projectStartDate),
      plannedOpeningDate: dto.plannedOpeningDate ? isoToDbDate(dto.plannedOpeningDate) : null,
    };
  }

  private async recordGenerated(
    tx: Prisma.TransactionClient,
    permits: Array<{ id: string; permitId: string }>,
    rules: ApplicableRule[],
    prefix: string,
  ): Promise<void> {
    if (!permits.length) return;
    const byPermit = new Map(rules.map((r) => [r.permitId, r]));
    await tx.permitStatusHistory.createMany({
      data: permits.map((pp) => {
        const rule = byPermit.get(pp.permitId)!;
        return {
          projectPermitId: pp.id,
          previousStatus: null,
          newStatus: 'NOT_STARTED' as const,
          remarks: `${prefix} ${rule.permitCode} rule v${rule.ruleVersion} (${rule.scope === 'CITY' ? 'city-specific' : 'shared'})`,
        };
      }),
    });
  }
}

function attributesOf(dto: CreateProjectDto): Attributes {
  return {
    areaSqFt: dto.areaSqFt,
    seatingCapacity: dto.seatingCapacity,
    servesFood: dto.servesFood,
    servesAlcohol: dto.servesAlcohol,
    hasSignage: dto.hasSignage,
  };
}
