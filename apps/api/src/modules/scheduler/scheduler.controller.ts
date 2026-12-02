import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ProjectScheduleService } from './project-schedule.service';

@ApiTags('Scheduling')
@Controller('projects/:id/schedule')
export class SchedulerController {
  constructor(private readonly schedules: ProjectScheduleService) {}

  @Get()
  @ApiOperation({
    summary: 'Dependency-aware earliest opening date',
    description:
      'Critical-path calculation over the permit DAG: Finish(P) = max(Finish(prereqs)) + Duration(P). Returns per-permit dates, critical path, blocked permits, unresolved dependencies, warnings and assumptions. If any permit is rejected the outcome is BLOCKED and no opening date is promised.',
  })
  @ApiOkResponse({ description: 'Schedule result' })
  @ApiNotFoundResponse({ description: 'Project not found' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.schedules.getSchedule(id);
  }
}
