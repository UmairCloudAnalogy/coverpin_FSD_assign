import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsInt, Max, Min } from 'class-validator';

/** Store attributes evaluated by the rules engine (shared by evaluation + projects). */
export class StoreAttributesDto {
  @ApiProperty({
    example: 2500,
    minimum: 50,
    maximum: 100000,
    description: 'Carpet area in square feet',
  })
  @IsInt()
  @Min(50)
  @Max(100000)
  areaSqFt: number;

  @ApiProperty({ example: 40, minimum: 0, maximum: 2000 })
  @IsInt()
  @Min(0)
  @Max(2000)
  seatingCapacity: number;

  @ApiProperty({ example: true })
  @IsBoolean()
  servesFood: boolean;

  @ApiProperty({ example: false })
  @IsBoolean()
  servesAlcohol: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  hasSignage: boolean;
}
