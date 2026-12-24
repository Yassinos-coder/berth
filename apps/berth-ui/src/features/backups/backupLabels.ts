import type { BackupEngine, BackupPolicy, BackupTrigger } from '@/interfaces/backups';

export const ENGINE_LABELS: Record<BackupEngine, string> = {
  postgres: 'Postgres',
  mysql: 'MySQL',
  mariadb: 'MariaDB',
  mongo: 'MongoDB',
  redis: 'Redis / Valkey',
  volume: 'Files in volumes',
  panel: 'Berth database and keys',
};

export const DATA_ENGINES: BackupEngine[] = ['postgres', 'mysql', 'mariadb', 'mongo', 'redis'];

export const TRIGGER_LABELS: Record<BackupTrigger, string> = {
  manual: 'Manual',
  schedule: 'Scheduled',
  safety: 'Before a restore',
  base: 'Continuous',
  import: 'Imported',
};

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function scheduleSummary(policy: BackupPolicy | null): string {
  if (!policy?.every) return policy?.continuous ? 'Continuous' : 'Manual only';
  const minute = String(policy.minute).padStart(2, '0');
  const time = `${String(policy.hour).padStart(2, '0')}:${minute}`;
  const when =
    policy.every === 'hourly'
      ? `Hourly at :${minute}`
      : policy.every === 'daily'
        ? `Daily at ${time}`
        : `${WEEKDAYS[policy.weekday]}s at ${time}`;
  return policy.continuous ? `${when}, continuous` : when;
}

export function fileSize(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** unit;
  return `${unit === 0 || value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}
