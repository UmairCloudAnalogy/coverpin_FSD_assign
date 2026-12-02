import { Injectable, Logger } from '@nestjs/common';
import type { City, Prisma } from '@prisma/client';
import {
  RULE_OPERATORS,
  type EvaluationResultDto,
  type RuleDto,
  type StoreProfile,
} from '@coverpin/shared';
import { PrismaService } from '../../prisma/prisma.service';
import {
  DependencyCycleError,
  DomainValidationError,
  EntityNotFoundError,
} from '../../common/errors/domain.error';
import { RulesEngine, RuleDefinition, RulesEvaluation } from '../rules-engine/rules-engine';
import { validateCondition } from '../rules-engine/condition-evaluator';
import { DependencyGraph } from '../rules-engine/dependency-graph';
import { PROFILE_FIELDS } from '../rules-engine/field-registry';
import { OPERATORS } from '../rules-engine/operator-registry';
import { CreateRuleDto } from './dto/create-rule.dto';
import { EvaluateRulesDto } from './dto/evaluate-rules.dto';
import { ListRulesQueryDto } from './dto/list-rules.query';

const ruleInclude = {
  permit: true,
  city: true,
  prerequisites: { include: { prerequisitePermit: { select: { code: true } } } },
} satisfies Prisma.PermitRuleInclude;

type RuleWithRelations = Prisma.PermitRuleGetPayload<{ include: typeof ruleInclude }>;

const REASON_TEXT: Record<string, string> = {
  CONDITIONS_NOT_MET: 'Rule conditions are not met by this store profile',
  OVERRIDDEN_BY_CITY_RULE: 'Shared rule overridden by a city-specific rule',
};

@Injectable()
export class RulesService {
  private readonly logger = new Logger(RulesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: RulesEngine,
  ) {}

  /** Active city-specific + shared rules for a city, mapped to engine input. */
  async loadRuleDefinitions(
    cityId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<RuleDefinition[]> {
    const rules = await db.permitRule.findMany({
      where: { isActive: true, permit: { isActive: true }, OR: [{ cityId }, { cityId: null }] },
      include: ruleInclude,
      orderBy: [{ permit: { name: 'asc' } }],
    });
    return rules.map(toRuleDefinition);
  }

  async resolveActiveCityByCode(code: string): Promise<City> {
    const city = await this.prisma.city.findUnique({ where: { code: code.toUpperCase() } });
    if (!city || !city.isActive) {
      throw new DomainValidationError(`City '${code}' is not a supported city`, { city: code });
    }
    return city;
  }

  /** Evaluate a profile for a city entity. Throws on invalid rule configuration. */
  async evaluateForCity(
    city: City,
    attributes: Omit<StoreProfile, 'city'>,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<RulesEvaluation> {
    const definitions = await this.loadRuleDefinitions(city.id, db);
    return this.engine.evaluate({ ...attributes, city: city.code }, definitions);
  }

  async evaluate(dto: EvaluateRulesDto): Promise<EvaluationResultDto> {
    const city = await this.resolveActiveCityByCode(dto.city);
    const result = await this.evaluateForCity(city, dto);
    return {
      city: result.city,
      totalPermits: result.applicable.length,
      permits: result.applicable.map((r) => ({
        permitId: r.permitId,
        ruleId: r.ruleId,
        ruleVersion: r.ruleVersion,
        code: r.permitCode,
        name: r.permitName,
        category: r.category,
        authority: r.issuingAuthority,
        leadTimeDays: r.leadTimeDays,
        prerequisites: r.prerequisites,
        scope: r.scope,
        conditions: r.conditions as EvaluationResultDto['permits'][number]['conditions'],
      })),
      processingOrder: result.processingOrder,
      parallelLevels: result.parallelLevels,
      notApplicable: result.excluded.map((e) => ({
        code: e.permitCode,
        name: e.permitName,
        reason: REASON_TEXT[e.reason] ?? e.reason,
      })),
    };
  }

  async findAll(query: ListRulesQueryDto): Promise<RuleDto[]> {
    const where: Prisma.PermitRuleWhereInput = {
      ...(query.includeInactive ? {} : { isActive: true }),
      ...(query.permitCode && { permit: { code: query.permitCode } }),
      ...(query.cityCode && { OR: [{ city: { code: query.cityCode } }, { cityId: null }] }),
    };
    const rules = await this.prisma.permitRule.findMany({
      where,
      include: ruleInclude,
      orderBy: [{ permit: { name: 'asc' } }, { cityId: 'asc' }, { ruleVersion: 'desc' }],
    });
    return rules.map(toRuleDto);
  }

  /** Metadata describing which fields and operators rule conditions may use. */
  getConditionSchema() {
    return {
      fields: Object.entries(PROFILE_FIELDS).map(([name, def]) => ({
        name,
        type: def.type,
        description: def.description,
      })),
      operators: RULE_OPERATORS.map((name) => ({ name, appliesTo: OPERATORS[name].appliesTo })),
      logical: ['all', 'any', 'not'],
    };
  }

  /**
   * Publishes a new rule version. Validates the condition tree, prerequisite
   * codes and - for every city - that the resulting effective rule set is
   * still acyclic. Runs in a transaction so the old version is deactivated
   * atomically.
   */
  async createVersion(dto: CreateRuleDto): Promise<RuleDto> {
    const issues = validateCondition(dto.conditions);
    if (issues.length) throw new DomainValidationError('Invalid rule conditions', { issues });
    if (dto.prerequisites.includes(dto.permitCode)) {
      throw new DependencyCycleError([dto.permitCode, dto.permitCode]);
    }

    return this.prisma.$transaction(async (tx) => {
      const permit = await tx.permit.findUnique({ where: { code: dto.permitCode } });
      if (!permit) throw new EntityNotFoundError('Permit', dto.permitCode);
      const city = dto.cityCode
        ? await tx.city.findUnique({ where: { code: dto.cityCode } })
        : null;
      if (dto.cityCode && !city) throw new EntityNotFoundError('City', dto.cityCode);

      const prereqPermits = await tx.permit.findMany({
        where: { code: { in: dto.prerequisites } },
      });
      const unknown = dto.prerequisites.filter((c) => !prereqPermits.some((p) => p.code === c));
      if (unknown.length)
        throw new DomainValidationError(`Unknown prerequisite permit(s): ${unknown.join(', ')}`, {
          unknown,
        });

      const scope = { permitId: permit.id, cityId: city?.id ?? null };
      const previous = await tx.permitRule.findFirst({
        where: scope,
        orderBy: { ruleVersion: 'desc' },
      });

      await tx.permitRule.updateMany({
        where: { ...scope, isActive: true },
        data: { isActive: false },
      });
      const created = await tx.permitRule.create({
        data: {
          ...scope,
          conditions: dto.conditions as Prisma.InputJsonValue,
          leadTimeDays: dto.leadTimeDays,
          issuingAuthority: dto.issuingAuthority,
          rationale: dto.rationale,
          ruleVersion: (previous?.ruleVersion ?? 0) + 1,
          prerequisites: { create: prereqPermits.map((p) => ({ prerequisitePermitId: p.id })) },
        },
        include: ruleInclude,
      });

      await this.assertAcyclicForAllCities(tx);
      this.logger.log(
        `Published ${permit.code} rule v${created.ruleVersion} (${city?.code ?? 'SHARED'})${previous ? `, superseding v${previous.ruleVersion}` : ''}`,
      );
      return toRuleDto(created);
    });
  }

  /** For each city, apply override precedence and ensure the dependency graph has no cycle. */
  private async assertAcyclicForAllCities(tx: Prisma.TransactionClient): Promise<void> {
    const [cities, rules] = await Promise.all([
      tx.city.findMany({ select: { id: true } }),
      tx.permitRule.findMany({ where: { isActive: true }, include: ruleInclude }),
    ]);
    const scopes: Array<string | null> = [null, ...cities.map((c) => c.id)];
    for (const cityId of scopes) {
      const effective = new Map<string, RuleWithRelations>();
      for (const r of rules.filter((x) => x.cityId === null)) effective.set(r.permitId, r);
      for (const r of rules.filter((x) => cityId !== null && x.cityId === cityId))
        effective.set(r.permitId, r);
      const graph = new DependencyGraph(
        [...effective.values()].map((r) => ({
          code: r.permit.code,
          prerequisites: r.prerequisites.map((d) => d.prerequisitePermit.code),
        })),
      );
      const cycle = graph.findCycle();
      if (cycle) throw new DependencyCycleError(cycle);
    }
  }
}

function toRuleDefinition(r: RuleWithRelations): RuleDefinition {
  return {
    ruleId: r.id,
    ruleVersion: r.ruleVersion,
    permitId: r.permitId,
    permitCode: r.permit.code,
    permitName: r.permit.name,
    category: r.permit.category,
    issuingAuthority: r.issuingAuthority ?? r.permit.issuingAuthority,
    cityCode: r.city?.code ?? null,
    conditions: r.conditions,
    leadTimeDays: r.leadTimeDays,
    prerequisites: r.prerequisites.map((d) => d.prerequisitePermit.code),
  };
}

function toRuleDto(r: RuleWithRelations): RuleDto {
  return {
    id: r.id,
    permit: { id: r.permit.id, code: r.permit.code, name: r.permit.name },
    city: r.city ? { id: r.city.id, code: r.city.code, name: r.city.name } : null,
    conditions: r.conditions as RuleDto['conditions'],
    leadTimeDays: r.leadTimeDays,
    ruleVersion: r.ruleVersion,
    isActive: r.isActive,
    prerequisites: r.prerequisites.map((d) => d.prerequisitePermit.code),
  };
}
