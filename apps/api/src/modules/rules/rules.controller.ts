import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiForbiddenResponse } from '@nestjs/swagger';
import { RulesService } from './rules.service';
import { RequirePermissions } from '../auth/auth.decorators';
import { EvaluateRulesDto } from './dto/evaluate-rules.dto';
import { CreateRuleDto } from './dto/create-rule.dto';
import { ListRulesQueryDto } from './dto/list-rules.query';

@ApiTags('Rules')
@Controller('rules')
export class RulesController {
  constructor(private readonly rules: RulesService) {}

  @Get()
  @ApiOperation({ summary: 'List permit rules (active by default)' })
  findAll(@Query() query: ListRulesQueryDto) {
    return this.rules.findAll(query);
  }

  @Get('schema')
  @ApiOperation({ summary: 'Fields, operators and logical nodes supported in rule conditions' })
  schema() {
    return this.rules.getConditionSchema();
  }

  @Post('evaluate')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Evaluate a store profile and return the applicable permits',
    description:
      'Loads active shared + city rules from PostgreSQL, applies city overrides, evaluates conditions, validates the dependency DAG and returns permits in processing order.',
  })
  @ApiOkResponse({
    description: 'Applicable permits with authority, lead time, prerequisites and rule info',
  })
  @ApiBadRequestResponse({ description: 'Invalid profile or unsupported city' })
  @ApiUnprocessableEntityResponse({
    description:
      'Stored rule configuration is invalid (bad condition, cycle, missing prerequisite)',
  })
  evaluate(@Body() dto: EvaluateRulesDto) {
    return this.rules.evaluate(dto);
  }

  @Post()
  @RequirePermissions('rule:publish')
  @ApiForbiddenResponse({ description: 'Role lacks rule:publish' })
  @ApiOperation({
    summary: 'Publish a new rule version',
    description:
      'Deactivates the current version for the same (permit, city scope). Existing projects keep their snapshot.',
  })
  @ApiCreatedResponse({ description: 'Rule version created' })
  @ApiBadRequestResponse({ description: 'Invalid condition tree or unknown prerequisite' })
  @ApiUnprocessableEntityResponse({ description: 'Would introduce a dependency cycle' })
  @ApiConflictResponse({ description: 'Concurrent publish for the same scope' })
  create(@Body() dto: CreateRuleDto) {
    return this.rules.createVersion(dto);
  }
}
