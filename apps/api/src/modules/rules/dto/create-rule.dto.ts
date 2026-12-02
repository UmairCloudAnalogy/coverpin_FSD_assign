import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

/**
 * Creates a new rule *version* for (permit, city scope). The previously active
 * version for the same scope is deactivated; existing projects keep the
 * version they were generated from.
 */
export class CreateRuleDto {
  @ApiProperty({ example: 'FIRE_NOC' })
  @Transform(upper)
  @IsString()
  @MaxLength(60)
  permitCode: string;

  @ApiPropertyOptional({
    example: 'DELHI',
    nullable: true,
    description: 'Omit or null for a shared rule',
  })
  @IsOptional()
  @Transform(upper)
  @IsString()
  @MaxLength(40)
  cityCode?: string | null;

  @ApiProperty({
    example: { any: [{ field: 'seatingCapacity', operator: 'greaterThanOrEqual', value: 50 }] },
    description:
      'Condition tree using all / any / not and {field, operator, value} leaves. {} = always applies.',
  })
  @IsObject()
  conditions: Record<string, unknown>;

  @ApiProperty({ example: 45, minimum: 1, maximum: 730 })
  @IsInt()
  @Min(1)
  @Max(730)
  leadTimeDays: number;

  @ApiProperty({ example: ['BUILDING_OCCUPANCY'], type: [String] })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(20)
  @Transform(({ value }) =>
    Array.isArray(value)
      ? value.map((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v))
      : value,
  )
  @IsString({ each: true })
  prerequisites: string[];

  @ApiPropertyOptional({ example: 'Delhi Fire Service' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  issuingAuthority?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  rationale?: string;
}
