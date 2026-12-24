import { describe, expect, it } from 'vitest';
import { fileSize, scheduleSummary } from './backupLabels';
import type { BackupPolicy } from '@/interfaces/backups';

const policy = (over: Partial<BackupPolicy>): BackupPolicy => ({
  engine: 'postgres',
  port: 0,
  every: 'daily',
  hour: 3,
  minute: 5,
  weekday: 1,
  keepDaily: 7,
  keepWeekly: 4,
  keepMonthly: 3,
  verify: true,
  continuous: false,
  destinationIds: [],
  ...over,
});

describe('backup labels', () => {
  it('says when a schedule runs', () => {
    expect(scheduleSummary(null)).toBe('Manual only');
    expect(scheduleSummary(policy({}))).toBe('Daily at 03:05');
    expect(scheduleSummary(policy({ every: 'weekly' }))).toBe('Mondays at 03:05');
    expect(scheduleSummary(policy({ every: 'hourly', continuous: true }))).toBe('Hourly at :05, continuous');
  });

  it('sizes files', () => {
    expect(fileSize(0)).toBe('0 B');
    expect(fileSize(1536)).toBe('1.5 KB');
    expect(fileSize(5 * 1024 ** 3)).toBe('5.0 GB');
  });
});
