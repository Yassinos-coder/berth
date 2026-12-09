import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import type { ApiTokenScope } from '@prisma/client';

export class StartConnectDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  client!: string;

  @IsOptional()
  @IsIn(['read', 'deploy', 'full'])
  scope?: ApiTokenScope;
}

export class PollConnectDto {
  @IsString()
  @MinLength(20)
  @MaxLength(100)
  deviceSecret!: string;
}

export class ConnectCodeDto {
  @IsString()
  @MaxLength(20)
  code!: string;
}

export class ApproveConnectDto extends ConnectCodeDto {
  @IsIn(['read', 'deploy', 'full'])
  scope!: ApiTokenScope;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  expiresInDays?: number;
}
