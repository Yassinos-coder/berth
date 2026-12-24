import { IncidentImpact } from '@prisma/client';
import { ArrayMaxSize, ArrayUnique, IsArray, IsEnum, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

const present = (_: unknown, value: unknown) => value !== undefined;

export class UpdateIncidentDto {
  @ValidateIf(present) @IsString() @MinLength(1) @MaxLength(120) title?: string;
  @ValidateIf(present) @IsEnum(IncidentImpact) impact?: IncidentImpact;
  @ValidateIf(present) @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsString({ each: true }) serviceIds?: string[];
}
