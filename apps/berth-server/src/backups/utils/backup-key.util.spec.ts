import { describe, expect, it } from 'vitest';
import { BackupKeyUtil } from './backup-key.util';

describe('BackupKeyUtil', () => {
  it('locks a post-quantum key that only the password opens', async () => {
    const { recipient, lockedKey } = await BackupKeyUtil.generate('correct horse battery');

    expect(recipient.startsWith('age1pq1')).toBe(true);
    expect(lockedKey).toContain('BEGIN AGE ENCRYPTED FILE');
    expect(lockedKey).not.toContain('AGE-SECRET-KEY');
    await expect(BackupKeyUtil.unlock(lockedKey, 'correct horse battery')).resolves.toMatch(/^AGE-SECRET-KEY-PQ-1/);
    await expect(BackupKeyUtil.unlock(lockedKey, 'wrong password')).rejects.toThrow('Wrong backup password');
  }, 30_000);
});
