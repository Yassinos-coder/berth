import { IsIn, IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
import type { ApiTokenScope } from '@prisma/client';

export class CreateApiTokenDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  expiresInDays?: number;

  @IsOptional()
  @IsIn(['read', 'deploy', 'full'])
  scope?: ApiTokenScope;
}
