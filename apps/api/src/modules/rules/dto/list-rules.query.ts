import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class ListRulesQueryDto {
  @ApiPropertyOptional({
    example: 'DELHI',
    description: 'Rules that apply to this city (city-specific + shared)',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @MaxLength(40)
  cityCode?: string;

  @ApiPropertyOptional({ example: 'FIRE_NOC' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @MaxLength(60)
  permitCode?: string;

  @ApiPropertyOptional({ default: false, description: 'Include superseded rule versions' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeInactive?: boolean;
}
