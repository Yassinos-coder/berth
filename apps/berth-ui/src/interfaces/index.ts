import type {
  ServiceSpec,
  ServiceSource,
  ServiceState,
  ResourceLimits,
  ReplicaPolicy,
  DeployStrategy,
} from '@berth/protocol';
import type { ConfigIssue, ConfigMode, ConfigValue, ServiceConfig } from '@berth/config';

export interface HostDiskInfo {
  totalGb: number;
  freeGb: number;
  suggestedBudgetGb: number;
}

export interface SetupState {
  needsSetup: boolean;
  setupKeyRequired?: boolean;
  hostDisk?: HostDiskInfo | null;
}

export type Role = 'owner' | 'admin' | 'deployer' | 'viewer';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatarUrl?: string;
}

export type AgentStatus = 'online' | 'offline' | 'enrolling' | 'degraded';

export interface ServerUsage {
  cpuPct: number;
  memMb: number;
  memTotalMb: number;
  diskGb: number;
  diskTotalGb: number;
}

export interface ServerStorage {
  budgetGb: number | null;
  reservedGb: number;
  allocatedGb: number;
  allocatableGb: number | null;
  freeGb: number | null;
}

export interface Server {
  id: string;
  name: string;
  status: AgentStatus;
  ip: string;
  region: string;
  os: string;
  agentVersion: string;
  cpuCores: number;
  memoryMb: number;
  diskGb: number;
  serviceCount: number;
  storage?: ServerStorage;
  usage: ServerUsage;
  lastSeen: string;
  createdAt: string;
}

export type ServiceKind = 'image' | 'git' | 'database' | 'bucket';

export interface ServiceUsage {
  cpuPct: number;
  memMb: number;
}

export interface Service {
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
  volumePath?: string;
  replicas: number;
  replicaPolicy?: ReplicaPolicy;
  deployStrategy?: DeployStrategy;
  stopGracePeriodSeconds?: number;
  autoRollback?: boolean;
  diskLimited?: boolean;
  domain?: string;
  templateKind?: string;
  containerPort?: number;
  registryCredentialId?: string;
  targetPlatform?: 'linux/amd64' | 'linux/arm64';
  releaseCommand?: string;
  volumeUsage?: { usedMb: number; totalMb: number; at: string };
  internalDomains: string[];
  previewsEnabled: boolean;
  environmentId?: string;
  environmentName?: string;
  alertsMuted: boolean;
  previewOfId?: string;
  prNumber?: number;
  usage: ServiceUsage;
  lastDeployedAt?: string;
  lastSmartResourceAt?: string;
  /** Set when the service follows a berth.json. */
  config?: ServiceConfigLink;
  createdAt: string;
}

export interface ServiceConfigLink {
  stackId: string;
  path: string;
  mode: ConfigMode;
  key: string | null;
  overrides: string[];
}

export interface ConfigEntry {
  key: string | null;
  config: ServiceConfig;
  dependencies: string[];
}

/** What Berth found when it looked for a berth.json. */
export interface ConfigDetection {
  found: boolean;
  path: string;
  sha?: string;
  text?: string;
  mode?: ConfigMode;
  services: ConfigEntry[];
  errors: ConfigIssue[];
  warnings: ConfigIssue[];
}

export interface ConfigStackSummary {
  id: string;
  repo?: string;
  branch?: string;
  path: string;
  mode: ConfigMode;
  lastSha?: string;
  lastError?: string;
  lastAppliedAt?: string;
}

export interface ConfigStack extends ConfigStackSummary {
  services: { id: string; name: string; key: string | null; overrides: number }[];
}

export interface ConfigStackSync {
  stack: ConfigStack;
  failed: { serviceId: string; message: string }[];
  created: string[];
}

export interface ConfigOverride {
  path: string;
  fileValue: ConfigValue;
  currentValue: ConfigValue;
}

export interface ServiceConfigStatus {
  linked: boolean;
  stack?: ConfigStackSummary;
  key?: string | null;
  /** False when the file no longer declares this service. */
  inFile: boolean;
  overrides: ConfigOverride[];
  missingSecrets: string[];
}

export interface ConfigExport {
  path: string;
  mode: ConfigMode;
  text: string;
}

export interface RegistryImage {
  name: string;
  description: string;
  official: boolean;
  stars: number;
  pulls: number;
  templateKind?: string;
}

export interface RegistryTag {
  name: string;
  sizeMb?: number;
  lastUpdated?: string;
}

export interface ConnectionVariable {
  key: string;
  value: string;
  isSecret: boolean;
}

export interface SystemVersion {
  version: string;
  commit: string;
  latestCommit: string | null;
  updateAvailable: boolean;
  branch: string;
}

export interface ResourceSettings {
  enabled: boolean;
}

export interface PanelDomainSettings {
  domain: string;
}

export interface PanelHttpSettings extends PanelDomainSettings {
  enabled: boolean;
}

export interface Connection {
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

export type DeploymentStatus =
  | 'queued'
  | 'building'
  | 'deploying'
  | 'live'
  | 'failed'
  | 'canceled';

export interface Deployment {
  id: string;
  serviceId: string;
  serviceName: string;
  status: DeploymentStatus;
  trigger: 'push' | 'manual' | 'rollback' | 'redeploy';
  branch?: string;
  commitSha?: string;
  commitMessage?: string;
  author?: string;
  durationSeconds?: number;
  /** The berth.json read for this deploy. */
  configPath?: string;
  /** Why the berth.json was rejected; the deploy did not run. */
  configError?: string;
  createdAt: string;
}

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

export interface Template {
  id: string;
  name: string;
  description: string;
  category: 'database' | 'storage' | 'cache' | 'app' | 'tooling';
  icon: string;
  accent: string;
  official: boolean;
  kind: string;
  app: boolean;
}

export type MemberStatus = 'active' | 'invited' | 'suspended';

export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: MemberStatus;
  avatarUrl?: string;
  lastActive: string;
}

export interface Enrollment {
  token: string;
  installCommand: string;
  expiresAt: string;
}

export interface DashboardStats {
  servers: number;
  serversOnline: number;
  services: number;
  servicesRunning: number;
  deploymentsToday: number;
  avgCpuPct: number;
  avgMemPct: number;
}

export interface ActivityItem {
  id: string;
  kind: 'deploy' | 'server' | 'member' | 'system';
  title: string;
  detail: string;
  actor: string;
  createdAt: string;
}

export interface ProxyHost {
  id: string;
  domain: string;
  path: string;
  serviceId: string;
  serviceName: string;
  targetPort: number;
  ssl: boolean;
  forceHttps: boolean;
  createdAt: string;
}

export interface TotpStatus {
  enabled: boolean;
}

export type ApiTokenScope = 'read' | 'deploy' | 'full';
export type ApiTokenKind = 'personal' | 'connect' | 'oauth';

export interface ApiToken {
  id: string;
  name: string;
  tokenPrefix: string;
  scope: ApiTokenScope;
  kind: ApiTokenKind;
  clientName: string | null;
  lastUsedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface CreatedApiToken extends ApiToken {
  token: string;
}

export type NotificationChannelKind = 'slack' | 'discord' | 'webhook' | 'email';

export interface NotificationChannel {
  id: string;
  name: string;
  kind: NotificationChannelKind;
  enabled: boolean;
  webhookUrl?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  emailFrom?: string;
  emailTo?: string;
  createdAt: string;
}

export interface BackupTarget {
  id: string;
  name: string;
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  createdAt: string;
}

export type BackupStatus = 'running' | 'success' | 'failed';

export interface Backup {
  id: string;
  serviceId: string;
  backupTargetId: string;
  backupTargetName: string;
  status: BackupStatus;
  sizeBytes?: number;
  errorMessage?: string;
  startedAt: string;
  finishedAt?: string;
}

export interface RegistryCredential {
  id: string;
  name: string;
  server: string;
  username: string;
  createdAt: string;
}

export interface ActiveSession {
  id: string;
  userAgent: string;
  ip: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

export interface TotpSetup {
  otpauthUrl: string;
  qrCodeDataUrl: string;
}

export interface RecoveryCodes {
  recoveryCodes: string[];
}

export type { ServiceSpec, ServiceSource, ServiceState, ResourceLimits };

export interface EdgeTraffic {
  hasTraffic: boolean;
  requests: number;
  errors4xx: number;
  errors5xx: number;
  errorRatePct: number;
  p95Ms: number;
  series: { ts: number; requests: number; errors5xx: number }[];
}
