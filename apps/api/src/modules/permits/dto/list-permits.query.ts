import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PermitCategory } from '@prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class ListPermitsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: PermitCategory })
  @IsOptional()
  @IsEnum(PermitCategory)
  category?: PermitCategory;

  @ApiPropertyOptional({ description: 'Case-insensitive search on name or code' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
