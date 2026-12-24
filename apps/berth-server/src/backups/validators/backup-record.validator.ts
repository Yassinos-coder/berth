import type { BackupRecord } from '@berth/protocol';

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const ENGINES = ['postgres', 'mysql', 'mariadb', 'mongo', 'redis', 'volume', 'panel'];
const STATUSES = ['running', 'success', 'failed'];

/** An agent's report is input from another machine: nothing malformed reaches the database. */
export class BackupRecordValidator {
  static isValid(record: unknown): record is BackupRecord {
    if (typeof record !== 'object' || record === null) return false;
    const r = record as Partial<BackupRecord>;
    const strings = [r.serviceName, r.format, r.trigger, r.fileName, r.lockedKey, r.startedAt];
    return (
      strings.every((value) => typeof value === 'string' && value.length <= 8_192) &&
      typeof r.id === 'string' &&
      ID.test(r.id) &&
      typeof r.serviceId === 'string' &&
      ID.test(r.serviceId) &&
      ENGINES.includes(r.engine as string) &&
      STATUSES.includes(r.status as string) &&
      !Number.isNaN(Date.parse(r.startedAt as string)) &&
      Number.isSafeInteger(r.sizeBytes) &&
      Array.isArray(r.copies)
    );
  }
}
