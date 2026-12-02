import { Injectable } from '@nestjs/common';
import type { City } from '@prisma/client';
import type { CityDto } from '@coverpin/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { EntityNotFoundError } from '../../common/errors/domain.error';

export const toCityDto = (c: City): CityDto => ({
  id: c.id,
  name: c.name,
  code: c.code,
  state: c.state,
  isActive: c.isActive,
});

@Injectable()
export class CitiesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(includeInactive = false): Promise<CityDto[]> {
    const cities = await this.prisma.city.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: { name: 'asc' },
    });
    return cities.map(toCityDto);
  }

  async findOne(id: string): Promise<CityDto> {
    return toCityDto(await this.getEntity(id));
  }

  async getEntity(id: string): Promise<City> {
    const city = await this.prisma.city.findUnique({ where: { id } });
    if (!city) throw new EntityNotFoundError('City', id);
    return city;
  }
}
