import type {
  BackupCopy,
  BackupEngine,
  BackupFormat,
  BackupRunStatus,
  BackupTrigger,
} from '@berth/protocol';

export const PANEL_SUBJECT = 'panel';
export const DATA_ENGINES: BackupEngine[] = ['postgres', 'mysql', 'mariadb', 'mongo', 'redis'];

export interface BackupKeyDto {
  configured: boolean;
  createdAt?: string;
}

export interface BackupDestinationDto {
  id: string;
  name: string;
  kind: 'sftp' | 's3';
  host: string;
  port: number;
  username: string;
  path: string;
  /** To paste into the other server's `authorized_keys`. */
  publicKey: string;
  /** Fingerprint of the other server, once it has been seen. */
  hostFingerprint?: string;
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  testedAt?: string;
  testError?: string;
}

export interface BackupPolicyDto {
  engine: BackupEngine;
  port: number;
  every: 'hourly' | 'daily' | 'weekly' | null;
  hour: number;
  minute: number;
  weekday: number;
  keepDaily: number;
  keepWeekly: number;
  keepMonthly: number;
  verify: boolean;
  continuous: boolean;
  destinationIds: string[];
}

export interface BackupDto {
  id: string;
  subject: string;
  serviceId: string | null;
  serviceName: string;
  serverId: string;
  engine: BackupEngine;
  format: BackupFormat;
  trigger: BackupTrigger;
  status: BackupRunStatus;
  verified: boolean | null;
  sizeBytes: number;
  sha256?: string;
  error?: string;
  copies: (BackupCopy & { destinationName: string })[];
  fileName: string;
  startedAt: string;
  finishedAt?: string;
  restore?: RestoreState;
}

export interface RestoreState {
  state: 'running' | 'done' | 'failed';
  error?: string;
  startedAt: string;
}

/** Something that can be backed up: a service with data, or Berth itself. */
export interface BackupSubjectDto {
  subject: string;
  name: string;
  serverId: string;
  serverName: string;
  /** Why the server cannot take commands right now. */
  unavailable: string | null;
  /** What it looks like, used until a policy says otherwise. */
  suggested: { engine: BackupEngine; port: number };
  policy: BackupPolicyDto | null;
  lastBackup: BackupDto | null;
  lastSuccessAt: string | null;
}

export interface DataTables {
  databases: string[];
  database: string;
  tables: { schema: string; name: string; rows: number | null }[];
}

export interface DataRows {
  columns: string[];
  rows: (string | null)[][];
  offset: number;
  next: number | null;
}
