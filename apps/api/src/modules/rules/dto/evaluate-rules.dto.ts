import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { StoreAttributesDto } from './store-profile.dto';

export class EvaluateRulesDto extends StoreAttributesDto {
  @ApiProperty({ example: 'DELHI', description: 'City code (case-insensitive)' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  @Matches(/^[A-Z][A-Z0-9_]*$/, { message: 'city must be a city code such as DELHI' })
  city: string;
}
