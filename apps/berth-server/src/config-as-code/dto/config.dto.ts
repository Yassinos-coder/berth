import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CONFIG_MAX_BYTES, CONFIG_MAX_SERVICES } from '@berth/config';

// owner/repo only: the value is placed in GitHub API paths.
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const BRANCH = /^[^\s~^:?*[\\]{1,255}$/;
const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

export class DetectConfigQueryDto {
  @Matches(REPO, { message: 'repo must look like owner/repo' })
  repo!: string;

  @Matches(BRANCH, { message: 'branch is not a valid branch name' })
  branch!: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  rootDirectory?: string;
}

export class PreviewConfigDto {
  @IsString()
  @MaxLength(CONFIG_MAX_BYTES)
  document!: string;
}

export class ConfigSecretDto {
  @Matches(ENV_KEY)
  key!: string;

  @IsString()
  @MaxLength(32_768)
  value!: string;
}

export class ConfigStackServiceDto {
  /** The service key in a multi-service file; left out for a single-service file. */
  @IsOptional()
  @IsString()
  key?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(63)
  name?: string;

  @IsOptional()
  @IsBoolean()
  skip?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ConfigSecretDto)
  secrets?: ConfigSecretDto[];

  /** Settings changed before the first deploy, in berth.json shape. Checked against the file schema. */
  @IsOptional()
  @IsObject()
  overrides?: Record<string, unknown>;
}

export class CreateConfigStackDto {
  @IsString()
  serverId!: string;

  @IsOptional()
  @IsString()
  environmentId?: string;

  @IsOptional()
  @Matches(REPO, { message: 'repo must look like owner/repo' })
  repo?: string;

  @IsOptional()
  @Matches(BRANCH, { message: 'branch is not a valid branch name' })
  branch?: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  path?: string;

  /** A pasted berth.json, for a stack that does not follow a repository. */
  @IsOptional()
  @IsString()
  @MaxLength(CONFIG_MAX_BYTES)
  document?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CONFIG_MAX_SERVICES)
  @ValidateNested({ each: true })
  @Type(() => ConfigStackServiceDto)
  services?: ConfigStackServiceDto[];
}

export class SyncConfigServiceSecretsDto {
  @IsString()
  key!: string;

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ConfigSecretDto)
  secrets!: ConfigSecretDto[];
}

export class SyncConfigStackDto {
  @IsOptional()
  @IsString()
  @MaxLength(CONFIG_MAX_BYTES)
  document?: string;

  /** Secret values for services the file gained. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CONFIG_MAX_SERVICES)
  @ValidateNested({ each: true })
  @Type(() => SyncConfigServiceSecretsDto)
  services?: SyncConfigServiceSecretsDto[];
}

export class RevertConfigDto {
  /** Override paths to revert; empty or missing reverts all of them. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  paths?: string[];
}

export class LinkConfigDto {
  @IsOptional()
  @IsString()
  @MaxLength(512)
  path?: string;
}
