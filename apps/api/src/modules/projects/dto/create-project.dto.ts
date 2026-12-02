import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { StoreAttributesDto } from '../../rules/dto/store-profile.dto';
import { IsCalendarDate, IsOnOrAfter } from '../../../common/validators/is-calendar-date.validator';

export class CreateProjectDto extends StoreAttributesDto {
  @ApiProperty({ example: 'Connaught Place Reserve' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(120)
  projectName: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  cityId: string;

  @ApiProperty({ example: '2025-07-01', description: 'Date permit work can begin (YYYY-MM-DD)' })
  @IsCalendarDate()
  projectStartDate: string;

  @ApiPropertyOptional({
    example: '2025-12-15',
    nullable: true,
    description: 'Target opening date (YYYY-MM-DD)',
  })
  @IsOptional()
  @IsCalendarDate()
  @IsOnOrAfter('projectStartDate')
  plannedOpeningDate?: string | null;
}

/** PUT = full replacement of the editable project profile. */
export class UpdateProjectDto extends CreateProjectDto {}
