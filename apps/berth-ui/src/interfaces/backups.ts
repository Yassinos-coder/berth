export type BackupEngine = 'postgres' | 'mysql' | 'mariadb' | 'mongo' | 'redis' | 'volume' | 'panel';
export type BackupTrigger = 'manual' | 'schedule' | 'safety' | 'base' | 'import';
export type BackupStatus = 'running' | 'success' | 'failed';
export type BackupEvery = 'hourly' | 'daily' | 'weekly';

export interface BackupKeyInfo {
  configured: boolean;
  createdAt?: string;
}

export interface BackupCopy {
  destinationId: string;
  destinationName: string;
  ok: boolean;
  error?: string;
  at: string;
}

export interface Backup {
  id: string;
  subject: string;
  serviceId: string | null;
  serviceName: string;
  serverId: string;
  engine: BackupEngine;
  format: 'native' | 'custom' | 'basebackup';
  trigger: BackupTrigger;
  status: BackupStatus;
  verified: boolean | null;
  sizeBytes: number;
  sha256?: string;
  error?: string;
  copies: BackupCopy[];
  fileName: string;
  startedAt: string;
  finishedAt?: string;
  restore?: { state: 'running' | 'done' | 'failed'; error?: string; startedAt: string };
}

export interface BackupPolicy {
  engine: BackupEngine;
  port: number;
  every: BackupEvery | null;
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

export interface BackupSubject {
  subject: string;
  name: string;
  serverId: string;
  serverName: string;
  unavailable: string | null;
  suggested: { engine: BackupEngine; port: number };
  policy: BackupPolicy | null;
  lastBackup: Backup | null;
  lastSuccessAt: string | null;
}

export interface BackupDestination {
  id: string;
  name: string;
  kind: 'sftp' | 's3';
  host: string;
  port: number;
  username: string;
  path: string;
  publicKey: string;
  hostFingerprint?: string;
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  testedAt?: string;
  testError?: string;
}

export interface BackupDestinationInput {
  name: string;
  kind: 'sftp' | 's3';
  host?: string;
  port?: number;
  username?: string;
  path?: string;
  endpoint?: string;
  bucket?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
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
