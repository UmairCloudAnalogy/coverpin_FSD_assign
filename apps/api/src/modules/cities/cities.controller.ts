import { Controller, Get, Param, ParseBoolPipe, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { CityDto } from '@coverpin/shared';
import { CitiesService } from './cities.service';

@ApiTags('Cities')
@Controller('cities')
export class CitiesController {
  constructor(private readonly cities: CitiesService) {}

  @Get()
  @ApiOperation({ summary: 'List supported cities' })
  @ApiQuery({ name: 'includeInactive', required: false, type: Boolean })
  @ApiOkResponse({ description: 'Cities ordered by name' })
  findAll(
    @Query('includeInactive', new ParseBoolPipe({ optional: true })) includeInactive?: boolean,
  ): Promise<CityDto[]> {
    return this.cities.findAll(includeInactive ?? false);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a city by id' })
  @ApiNotFoundResponse({ description: 'City not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<CityDto> {
    return this.cities.findOne(id);
  }
}
