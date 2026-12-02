import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PERMIT_STATUSES, type PermitStatus } from '@coverpin/shared';
import { IsCalendarDate } from '../../../common/validators/is-calendar-date.validator';

export class UpdatePermitStatusDto {
  @ApiProperty({ enum: PERMIT_STATUSES, example: 'FILED' })
  @IsIn(PERMIT_STATUSES)
  status: PermitStatus;

  @ApiPropertyOptional({
    example: '2025-07-05',
    description: 'When the change happened (YYYY-MM-DD). Defaults to today.',
  })
  @IsOptional()
  @IsCalendarDate()
  effectiveDate?: string;

  @ApiPropertyOptional({
    description: 'Audit remark; required for FILED->REJECTED and APPROVED->FILED',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  remarks?: string;

  @ApiPropertyOptional({ description: 'Replaces the permit working notes' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
