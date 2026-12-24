import type { DeploymentStatus, ServiceKind, ServiceState } from '@prisma/client';
import type {
  DeployStrategy,
  ReplicaPolicy,
  ResourceLimits,
  ServiceSource,
} from '@berth/protocol';

export type LogStream = 'stdout' | 'stderr' | 'build' | 'system';

export interface LogLine {
  id: string;
  ts: number;
  stream: LogStream;
  line: string;
}

export interface MetricPoint {
  ts: number;
  cpuPct: number;
  memMb: number;
  netRxMb: number;
  netTxMb: number;
}

export interface MetricPeak {
  cpuPct: number;
  memMb: number;
}

export interface ServiceDto {
  volumePath?: string;
  id: string;
  name: string;
  kind: ServiceKind;
  state: ServiceState;
  /** Status of a deploy still in progress; the container state stays in `state`. */
  activeDeployment?: DeploymentStatus;
  serverId: string;
  serverName: string;
  source: ServiceSource;
  resources: ResourceLimits;
  diskGb?: number;
  replicas: number;
  domain?: string;
  templateKind?: string;
  containerPort?: number;
  registryCredentialId?: string;
  targetPlatform?: string;
  releaseCommand?: string;
  internalDomains: string[];
  previewsEnabled: boolean;
  environmentId?: string;
  environmentName?: string;
  alertsMuted: boolean;
  replicaPolicy?: ReplicaPolicy;
  deployStrategy: DeployStrategy;
  stopGracePeriodSeconds: number;
  autoRollback: boolean;
  autoDeploy: boolean;
  watchPaths: string[];
  diskLimited: boolean;
  volumeUsage?: { usedMb: number; totalMb: number; at: string };
  previewOfId?: string;
  prNumber?: number;
  /** Set when a berth.json manages this service. */
  config?: {
    stackId: string;
    path: string;
    mode: 'single' | 'multi';
    key: string | null;
    /** Settings changed in the panel that win over the file. */
    overrides: string[];
  };
  usage: { cpuPct: number; memMb: number };
  lastDeployedAt?: string;
  lastSmartResourceAt?: string;
  createdAt: string;
}

export interface ConnectionVariable {
  key: string;
  value: string;
  isSecret: boolean;
}

export interface ConnectionDto {
  available: boolean;
  publicNetworking: boolean;
  scheme?: string;
  username?: string;
  password?: string;
  database?: string;
  host?: string;
  port?: number;
  privateUrl?: string;
  publicUrl?: string;
  sftpUrl?: string;
  variables: ConnectionVariable[];
}

export interface InitScript {
  name: string;
  content: string;
}

export interface DatabaseConfig {
  supported: boolean;
  settings: string[];
}
