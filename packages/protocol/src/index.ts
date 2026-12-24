export const PROTOCOL_VERSION = 3;
/** Agents older than this ignore backup and data commands. */
export const BACKUP_PROTOCOL_VERSION = 3;
export const MIN_SUPPORTED_AGENT_PROTOCOL = 1;

export interface ReplicaPolicy {
  minReplicas: number;
  maxReplicas: number;
  targetCpuPct: number;
  targetMemoryPct: number;
  strategy: 'manual' | 'cpu' | 'memory' | 'balanced';
  cooldownSeconds: number;
}

export type DeployStrategy = 'rolling' | 'recreate';

export interface ReplicaScalePlan {
  serviceId: string;
  currentReplicas: number;
  desiredReplicas: number;
  reason: string;
  strategy: ReplicaPolicy['strategy'];
  changed: boolean;
}

export interface ServiceSpec {
  id: string;
  name: string;
  serverId: string;
  source: ServiceSource;
  env: EnvVar[];
  ports: PortMapping[];
  volumes: VolumeMount[];
  command: string[];
  aliases: string[];
  resources: ResourceLimits;
  healthCheck?: HealthCheck;
  restartPolicy: RestartPolicy;
  replicas: number;
  replicaPolicy?: ReplicaPolicy;
  deployStrategy?: DeployStrategy;
  stopGracePeriodSeconds?: number;
  templateKind?: string;
  registryAuth?: RegistryAuth;
  targetPlatform?: 'linux/amd64' | 'linux/arm64';
  releaseCommand?: string;
  /** Files a database image runs when its data volume is empty. Omitted when there are none. */
  initScripts?: { name: string; content: string }[];
}

export interface EdgeStatEntry {
  domain: string;
  requests: number;
  status4xx: number;
  status5xx: number;
  p95Ms: number;
}

export interface VolumeUsageEntry {
  name: string;
  usedMb: number;
  totalMb: number;
}

export interface RegistryAuth {
  server: string;
  username: string;
  password: string;
}

export type BackupEngine = 'postgres' | 'mysql' | 'mariadb' | 'mongo' | 'redis' | 'volume' | 'panel';
export type BackupFormat = 'native' | 'custom' | 'basebackup';
export type BackupTrigger = 'manual' | 'schedule' | 'safety' | 'base' | 'import';
export type BackupRunStatus = 'running' | 'success' | 'failed';

export interface BackupSchedule {
  every: 'hourly' | 'daily' | 'weekly';
  hour: number;
  minute: number;
  /** 0 is Sunday. */
  weekday: number;
}

export interface BackupKeep {
  daily: number;
  weekly: number;
  monthly: number;
}

export interface BackupDestinationSpec {
  id: string;
  name: string;
  kind: 'sftp' | 's3';
  host?: string;
  port?: number;
  username?: string;
  path?: string;
  privateKey?: string;
  /** The `known_hosts` line accepted when the destination was added. */
  hostKey?: string;
  endpoint?: string;
  bucket?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
}

export interface BackupJob {
  policyId: string;
  serviceId: string;
  serviceName: string;
  engine: BackupEngine;
  /** 0 means the engine's usual port. */
  port: number;
  containerName: string;
  schedule?: BackupSchedule;
  keep: BackupKeep;
  verify: boolean;
  continuous: boolean;
  /** The age public key backups are encrypted to. */
  recipient: string;
  /** The matching private key, locked with the backup password. */
  lockedKey: string;
  destinations: BackupDestinationSpec[];
}

export interface BackupCopy {
  destinationId: string;
  ok: boolean;
  error?: string;
  at: string;
}

export interface BackupRecord {
  id: string;
  policyId?: string;
  serviceId: string;
  serviceName: string;
  engine: BackupEngine;
  format: BackupFormat;
  trigger: BackupTrigger;
  status: BackupRunStatus;
  startedAt: string;
  finishedAt?: string;
  sizeBytes: number;
  sha256?: string;
  verified?: boolean;
  error?: string;
  copies: BackupCopy[];
  fileName: string;
  lockedKey: string;
}

export interface BackupRestoreTarget {
  serviceId: string;
  serviceName: string;
  containerName: string;
  engine: BackupEngine;
  port: number;
}

export type DataQuery =
  | { op: 'tables'; database: string }
  | { op: 'rows'; database: string; schema: string; table: string; offset: number };

export type BackupCommand =
  | { kind: 'plan'; jobs: BackupJob[] }
  | { kind: 'run'; job: BackupJob; backupId: string }
  | {
      kind: 'restore';
      backupId: string;
      /** The unlocked private key. Held in memory for this restore only. */
      identity: string;
      target: BackupRestoreTarget;
      safety: BackupJob | null;
      pointInTime?: string;
    }
  | { kind: 'delete'; backupId: string }
  | { kind: 'send'; backupId: string; ticket: string }
  | { kind: 'receive'; ticket: string; backupId: string; job: BackupJob; fileName: string }
  | { kind: 'testDestination'; destination: BackupDestinationSpec }
  | { kind: 'query'; containerName: string; engine: BackupEngine; port: number; query: DataQuery };

export type ServiceSource =
  | { kind: 'image'; image: string; tag: string }
  | { kind: 'git'; repo: string; branch: string; build: BuildConfig };

export interface BuildConfig {
  builder: 'auto' | 'railpack' | 'nixpacks' | 'dockerfile';
  dockerfilePath?: string;
  buildArgs?: Record<string, string>;
  rootDirectory?: string;
  buildCommand?: string;
  startCommand?: string;
  revision?: string;
  pinned?: boolean;
}

export interface ResourceLimits {
  cpuCores: number;
  memoryMb: number;
  cpuShares?: number;
  pidsLimit?: number;
}

export interface PortMapping {
  containerPort: number;
  domain?: string;
  public: boolean;
}

export interface VolumeMount {
  name: string;
  mountPath: string;
  sizeGb?: number;
}

export interface EnvVar {
  key: string;
  value: string;
  isSecret: boolean;
}

export interface HealthCheck {
  path?: string;
  port?: number;
  intervalSeconds: number;
  timeoutSeconds: number;
  retries: number;
}

export type RestartPolicy = 'no' | 'on-failure' | 'always' | 'unless-stopped';

export type ServiceState =
  | 'building'
  | 'starting'
  | 'running'
  | 'unhealthy'
  | 'stopped'
  | 'crashed';

export interface ServerSpecs {
  hostname: string;
  cpuCores: number;
  memoryMb: number;
  diskGb: number;
  os: string;
}

export interface FailedApply {
  serviceId: string;
  reason: string;
}

export interface ProxyRoute {
  domain: string;
  // Always a normalized, leading-slash path with no trailing slash — "/" means
  // no restriction (matches the whole domain), anything else is a prefix match
  // scoped to that path, letting multiple services share one domain.
  path: string;
  serviceId: string;
  targetPort: number;
  tls: boolean;
  forceHttps: boolean;
  // Set on every request forwarded to the service (replacing the client's value).
  requestHeaders?: Record<string, string>;
}

export interface PanelRoute {
  domain: string;
}

export type PanelToAgent =
  | {
      type: 'Reconcile';
      services: ServiceSpec[];
      proxies: ProxyRoute[];
      panel?: PanelRoute;
      /** Domains that serve only a public status page. */
      statusDomains?: string[];
      forceServiceIds?: string[];
      correlationId?: string;
    }
  | { type: 'RemoveService'; serviceId: string }
  | { type: 'StreamLogs'; serviceId: string; follow: boolean }
  | { type: 'GetMetrics'; serviceId?: string }
  | { type: 'SelfUpdate' }
  | { type: 'RenewCertificate' }
  | { type: 'CertificateIssued'; certPem: string }
  | { type: 'Backup'; requestId?: string; command: BackupCommand }
  | { type: 'ExecStart'; sessionId: string; containerName: string }
  | { type: 'ExecInput'; sessionId: string; data: string }
  | { type: 'ExecStop'; sessionId: string }
  | { type: 'ExecResize'; sessionId: string; cols: number; rows: number };

export type AgentToPanel =
  | { type: 'Enrolled'; agentId: string; serverSpecs: ServerSpecs }
  | { type: 'CertificateRenewal'; csr: string }
  | { type: 'ServiceStatus'; serviceId: string; state: ServiceState; containerId?: string; deployed: boolean; revision?: string }
  | { type: 'BuildProgress'; serviceId: string; stage: string; logChunk: string }
  | { type: 'LogChunk'; serviceId: string; line: string; ts: number }
  | {
      type: 'Metrics';
      serviceId: string;
      cpuPct: number;
      memMb: number;
      netRxMb: number;
      netTxMb: number;
    }
  | { type: 'VolumeUsage'; volumes: VolumeUsageEntry[] }
  | { type: 'EdgeStats'; entries: EdgeStatEntry[] }
  | { type: 'HostUsage'; diskUsedGb: number; diskTotalGb: number }
  | { type: 'ReconcileResult'; applied: string[]; failed: FailedApply[]; revisions?: Record<string, string> }
  | { type: 'BackupRecords'; records: BackupRecord[] }
  | { type: 'BackupRemoved'; ids: string[] }
  | { type: 'AgentReply'; requestId: string; ok: boolean; data?: unknown; error?: string }
  | { type: 'ExecOutput'; sessionId: string; data: string }
  | { type: 'ExecExit'; sessionId: string; exitCode: number | null };

const MIN_RESERVE_GB = 2;
const RESERVE_FRACTION = 0.15;

export class StorageMath {
  static reserveGb(budgetGb: number): number {
    return Math.max(MIN_RESERVE_GB, Math.ceil(budgetGb * RESERVE_FRACTION));
  }

  static allocatableGb(budgetGb: number): number {
    return Math.max(0, budgetGb - StorageMath.reserveGb(budgetGb));
  }
}

export * from './advisor.js';

export * from './backup-file.js';
