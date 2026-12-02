import { Injectable } from '@nestjs/common';
import type { Permit, Prisma } from '@prisma/client';
import type { PermitDto } from '@coverpin/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { EntityNotFoundError } from '../../common/errors/domain.error';
import { Paginated } from '../../common/dto/pagination.dto';
import { ListPermitsQueryDto } from './dto/list-permits.query';

export const toPermitDto = (p: Permit): PermitDto => ({
  id: p.id,
  name: p.name,
  code: p.code,
  description: p.description,
  issuingAuthority: p.issuingAuthority,
  category: p.category,
  isActive: p.isActive,
});

@Injectable()
export class PermitsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: ListPermitsQueryDto): Promise<Paginated<PermitDto>> {
    const where: Prisma.PermitWhereInput = {
      isActive: true,
      ...(query.category && { category: query.category }),
      ...(query.search && {
        OR: [
          { name: { contains: query.search, mode: 'insensitive' } },
          { code: { contains: query.search, mode: 'insensitive' } },
        ],
      }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.permit.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: query.skip,
        take: query.pageSize,
      }),
      this.prisma.permit.count({ where }),
    ]);
    return Paginated.of(items.map(toPermitDto), total, query);
  }

  async findOne(id: string) {
    const permit = await this.prisma.permit.findUnique({
      where: { id },
      include: {
        rules: {
          where: { isActive: true },
          include: { city: true, prerequisites: { include: { prerequisitePermit: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!permit) throw new EntityNotFoundError('Permit', id);
    return {
      ...toPermitDto(permit),
      rules: permit.rules.map((r) => ({
        id: r.id,
        city: r.city ? { id: r.city.id, code: r.city.code, name: r.city.name } : null,
        scope: r.cityId ? 'CITY' : 'SHARED',
        conditions: r.conditions,
        leadTimeDays: r.leadTimeDays,
        issuingAuthority: r.issuingAuthority ?? permit.issuingAuthority,
        ruleVersion: r.ruleVersion,
        rationale: r.rationale,
        prerequisites: r.prerequisites.map((d) => d.prerequisitePermit.code),
      })),
    };
  }
}
