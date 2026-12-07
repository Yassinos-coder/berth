import type { Builder, DeployStrategy, Prisma } from '@prisma/client';
import type {
  ConfigIssue,
  ConfigMode,
  ConfigValue,
  ServiceConfig,
} from '@berth/config';

/** Columns a berth.json can set on a service. */
export interface ConfigUpdateFields {
  image?: string;
  tag?: string;
  builder?: Builder;
  rootDirectory?: string;
  dockerfilePath?: string;
  buildCommand?: string;
  startCommand?: string;
  targetPlatform?: string;
  releaseCommand?: string;
  command?: string[];
  replicas?: number;
  replicaPolicy?: Prisma.InputJsonValue;
  deployStrategy?: DeployStrategy;
  stopGracePeriodSeconds?: number;
  autoRollback?: boolean;
  cpuCores?: number;
  memoryMb?: number;
  cpuShares?: number;
  diskGb?: number;
  volumeLimited?: boolean;
  containerPort?: number;
  publicNetworking?: boolean;
  volumePath?: string;
  volumeName?: string;
  previewsEnabled?: boolean;
  alertsMuted?: boolean;
}

export interface ConfigEnvVar {
  key: string;
  value: string;
  isSecret: boolean;
}

export interface ConfigDomain {
  domain: string;
  path: string;
}

export interface ConfigSecretValue {
  key: string;
  value: string;
}

export interface ConfigCreateContext {
  name: string;
  serverId: string;
  environmentId?: string | null;
  repo: string | null;
  branch: string | null;
  secrets: ConfigSecretValue[];
}

export interface ConfigEntryDto {
  key: string | null;
  config: ServiceConfig;
  dependencies: string[];
}

/** What Berth found when it looked for a berth.json. */
export interface ConfigDetectionDto {
  found: boolean;
  path: string;
  sha?: string;
  text?: string;
  mode?: ConfigMode;
  services: ConfigEntryDto[];
  errors: ConfigIssue[];
  warnings: ConfigIssue[];
}

export interface ConfigStackSummaryDto {
  id: string;
  repo?: string;
  branch?: string;
  path: string;
  mode: ConfigMode;
  lastSha?: string;
  lastError?: string;
  lastAppliedAt?: string;
}

export interface ConfigStackDto extends ConfigStackSummaryDto {
  services: { id: string; name: string; key: string | null; overrides: number }[];
}

export interface ConfigOverrideDto {
  path: string;
  fileValue: ConfigValue;
  currentValue: ConfigValue;
}

/** The config-as-code state of one service, for its settings page. */
export interface ServiceConfigStatusDto {
  linked: boolean;
  stack?: ConfigStackSummaryDto;
  key?: string | null;
  /** False when the file no longer declares this service. */
  inFile: boolean;
  overrides: ConfigOverrideDto[];
  missingSecrets: string[];
}

export interface ConfigExportDto {
  path: string;
  mode: ConfigMode;
  text: string;
}

/** Outcome of re-reading a file and applying it to its services. */
export interface ConfigSyncResult {
  /** Service id → why its settings could not be applied. */
  failed: Map<string, string>;
  /** Services created because the file gained them. */
  created: string[];
  /** Services whose settings were applied. */
  applied: string[];
  /** Servers whose desired state changed and need a reconcile. */
  serverIds: string[];
}

export type ConfigStackWithServices = Prisma.ConfigStackGetPayload<{
  include: { services: { select: { id: true; name: true; configKey: true; configOverrides: true } } };
}>;
