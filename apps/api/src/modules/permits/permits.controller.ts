import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PermitsService } from './permits.service';
import { ListPermitsQueryDto } from './dto/list-permits.query';

@ApiTags('Permits')
@Controller('permits')
export class PermitsController {
  constructor(private readonly permits: PermitsService) {}

  @Get()
  @ApiOperation({ summary: 'List permit master data (paginated)' })
  @ApiOkResponse({ description: 'Paginated permits; pagination info in `meta`' })
  findAll(@Query() query: ListPermitsQueryDto) {
    return this.permits.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a permit with its active rules per city' })
  @ApiNotFoundResponse({ description: 'Permit not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.permits.findOne(id);
  }
}
