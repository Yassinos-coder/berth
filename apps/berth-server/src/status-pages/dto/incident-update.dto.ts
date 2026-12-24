import { IncidentStatus } from '@prisma/client';
import { IsEnum, IsString, MaxLength, MinLength } from 'class-validator';

export class IncidentUpdateBodyDto {
  @IsEnum(IncidentStatus) status!: IncidentStatus;
  @IsString() @MinLength(1) @MaxLength(2000) message!: string;
}
