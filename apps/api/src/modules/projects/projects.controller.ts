import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiForbiddenResponse } from '@nestjs/swagger';
import { ProjectsService } from './projects.service';
import { CurrentUser, RequirePermissions, type AuthenticatedUser } from '../auth/auth.decorators';
import { CreateProjectDto, UpdateProjectDto } from './dto/create-project.dto';
import { ListProjectsQueryDto } from './dto/list-projects.query';

@ApiTags('Store Projects')
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Post()
  @RequirePermissions('project:create')
  @ApiForbiddenResponse({ description: 'Role lacks project:create' })
  @ApiOperation({
    summary: 'Create a store project and generate its permit checklist',
    description:
      'Evaluates the rules for the store profile, validates dependencies and creates the project + checklist atomically.',
  })
  @ApiCreatedResponse({ description: 'Project with generated checklist, ordered by dependency' })
  @ApiBadRequestResponse({ description: 'Invalid store profile' })
  @ApiNotFoundResponse({ description: 'City not found' })
  @ApiUnprocessableEntityResponse({
    description: 'Rule configuration error (cycle / missing prerequisite / invalid condition)',
  })
  create(@Body() dto: CreateProjectDto, @CurrentUser() user: AuthenticatedUser) {
    return this.projects.create(dto, user.id);
  }

  @Get()
  @ApiOperation({ summary: 'List store projects (paginated, newest first)' })
  @ApiOkResponse({
    description: 'Project summaries with status, progress and estimated opening date',
  })
  findAll(@Query() query: ListProjectsQueryDto) {
    return this.projects.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a store project with its permit checklist' })
  @ApiNotFoundResponse({ description: 'Project not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.projects.findOne(id);
  }

  @Put(':id')
  @RequirePermissions('project:update')
  @ApiForbiddenResponse({ description: 'Role lacks project:update' })
  @ApiOperation({
    summary: 'Replace the store profile and re-evaluate the checklist',
    description:
      'Adds newly applicable permits, removes not-started permits that no longer apply. Permits with progress are never silently removed.',
  })
  @ApiConflictResponse({ description: 'Change would remove permits that already have progress' })
  @ApiNotFoundResponse({ description: 'Project not found' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProjectDto) {
    return this.projects.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('project:delete')
  @ApiForbiddenResponse({ description: 'Role lacks project:delete' })
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a store project and its checklist/history' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiNotFoundResponse({ description: 'Project not found' })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.projects.remove(id);
  }
}
