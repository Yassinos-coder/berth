import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import type { BackupEngine } from '@berth/protocol';

const PASSWORD_MIN = 12;
const ENGINES: BackupEngine[] = ['postgres', 'mysql', 'mariadb', 'mongo', 'redis', 'volume', 'panel'];
// What the agent accepts in an sftp batch file and a known_hosts line.
const HOST = /^[A-Za-z0-9.:-]+$/;
const USER = /^[A-Za-z0-9._-]+$/;
const PATH = /^[A-Za-z0-9._\/-]*$/;

export class SetupBackupKeyDto {
  @IsString()
  @MinLength(PASSWORD_MIN, { message: `The backup password needs at least ${PASSWORD_MIN} characters` })
  @MaxLength(200)
  password!: string;
}

export class ChangeBackupPasswordDto {
  @IsString()
  @MaxLength(200)
  currentPassword!: string;

  @IsString()
  @MinLength(PASSWORD_MIN, { message: `The backup password needs at least ${PASSWORD_MIN} characters` })
  @MaxLength(200)
  newPassword!: string;
}

export class SaveDestinationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @IsIn(['sftp', 's3'])
  kind!: 'sftp' | 's3';

  @ValidateIf((dto: SaveDestinationDto) => dto.kind === 'sftp')
  @Matches(HOST, { message: 'Enter a host name or IP address' })
  host?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  port?: number;

  @ValidateIf((dto: SaveDestinationDto) => dto.kind === 'sftp')
  @Matches(USER, { message: 'Enter the user name on the other server' })
  username?: string;

  @IsOptional()
  @Matches(PATH, { message: 'The folder can hold letters, numbers, dots, dashes and slashes' })
  path?: string;

  @ValidateIf((dto: SaveDestinationDto) => dto.kind === 's3')
  @IsString()
  @MinLength(1)
  endpoint?: string;

  @ValidateIf((dto: SaveDestinationDto) => dto.kind === 's3')
  @IsString()
  @MinLength(1)
  bucket?: string;

  @ValidateIf((dto: SaveDestinationDto) => dto.kind === 's3')
  @IsString()
  @MinLength(1)
  accessKeyId?: string;

  @ValidateIf((dto: SaveDestinationDto) => dto.kind === 's3')
  @IsString()
  @MinLength(1)
  secretAccessKey?: string;
}

export class SavePolicyDto {
  @IsIn(ENGINES)
  engine!: BackupEngine;

  @IsInt()
  @Min(0)
  @Max(65535)
  port!: number;

  @ValidateIf((dto: SavePolicyDto) => dto.every !== null)
  @IsIn(['hourly', 'daily', 'weekly'])
  every!: 'hourly' | 'daily' | 'weekly' | null;

  @IsInt()
  @Min(0)
  @Max(23)
  hour!: number;

  @IsInt()
  @Min(0)
  @Max(59)
  minute!: number;

  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @IsInt()
  @Min(0)
  @Max(365)
  keepDaily!: number;

  @IsInt()
  @Min(0)
  @Max(104)
  keepWeekly!: number;

  @IsInt()
  @Min(0)
  @Max(120)
  keepMonthly!: number;

  @IsBoolean()
  verify!: boolean;

  @IsBoolean()
  continuous!: boolean;

  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  destinationIds!: string[];
}

export class RestoreBackupDto {
  @IsString()
  @MaxLength(200)
  password!: string;

  /** Another service of the same kind on the same server; the backed up one by default. */
  @IsOptional()
  @IsString()
  targetServiceId?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  pointInTime?: string;
}

export class CheckPasswordDto {
  @IsString()
  @MaxLength(200)
  password!: string;
}

export class ListBackupsQueryDto {
  @IsOptional()
  @IsString()
  subject?: string;
}

export class ImportBackupQueryDto {
  @IsString()
  subject!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  fileName!: string;
}

export class TablesQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  database?: string;
}

export class RowsQueryDto extends TablesQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  schema?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(512)
  table!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}
