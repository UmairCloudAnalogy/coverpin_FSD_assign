import { Body, Controller, Get, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiForbiddenResponse } from '@nestjs/swagger';
import { TrackingService } from './tracking.service';
import { CurrentUser, RequirePermissions, type AuthenticatedUser } from '../auth/auth.decorators';
import { UpdatePermitStatusDto } from './dto/update-permit-status.dto';

@ApiTags('Permit Tracking')
@Controller('projects/:id/permits')
export class TrackingController {
  constructor(private readonly tracking: TrackingService) {}

  @Get()
  @ApiOperation({
    summary: 'Permit checklist for a project, in dependency order, with live estimates',
  })
  @ApiNotFoundResponse({ description: 'Project not found' })
  list(@Param('id', ParseUUIDPipe) id: string) {
    return this.tracking.listPermits(id);
  }

  @Patch(':projectPermitId/status')
  @RequirePermissions('permit:update-status')
  @ApiForbiddenResponse({ description: 'Role lacks permit:update-status' })
  @ApiOperation({
    summary: 'Update a permit status',
    description:
      'State machine: NOT_STARTED->FILED; FILED->APPROVED|REJECTED|NOT_STARTED; REJECTED->FILED|NOT_STARTED; APPROVED->FILED. Filing requires all prerequisites approved.',
  })
  @ApiOkResponse({ description: 'Updated permit' })
  @ApiBadRequestResponse({ description: 'Invalid body, future date, or missing remarks' })
  @ApiConflictResponse({
    description: 'Invalid transition, prerequisites not approved, or concurrent modification',
  })
  @ApiNotFoundResponse({ description: 'Project or project permit not found' })
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('projectPermitId', ParseUUIDPipe) projectPermitId: string,
    @Body() dto: UpdatePermitStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tracking.updateStatus(id, projectPermitId, dto, user.id);
  }

  @Get(':projectPermitId/history')
  @ApiOperation({ summary: 'Status change audit trail for a project permit' })
  history(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('projectPermitId', ParseUUIDPipe) projectPermitId: string,
  ) {
    return this.tracking.history(id, projectPermitId);
  }
}
