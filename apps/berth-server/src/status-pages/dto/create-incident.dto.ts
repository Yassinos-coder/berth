import { IncidentImpact, IncidentStatus } from '@prisma/client';
import { ArrayMaxSize, ArrayUnique, IsArray, IsEnum, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateIncidentDto {
  @IsString() @MaxLength(64) statusPageId!: string;
  @IsString() @MinLength(1) @MaxLength(120) title!: string;
  @IsString() @MinLength(1) @MaxLength(2000) message!: string;
  @IsEnum(IncidentStatus) status!: IncidentStatus;
  @IsEnum(IncidentImpact) impact!: IncidentImpact;
  @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsString({ each: true }) serviceIds!: string[];
}
