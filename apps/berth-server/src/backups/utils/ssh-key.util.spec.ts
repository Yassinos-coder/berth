import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SshKeyUtil } from './ssh-key.util';

function hasSshKeygen(): boolean {
  try {
    execFileSync('ssh-keygen', ['-?'], { stdio: 'ignore' });
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ENOENT';
  }
}

describe('SshKeyUtil', () => {
  it.skipIf(!hasSshKeygen())('writes a private key OpenSSH reads, matching the public key', () => {
    const { privateKey, publicKey } = SshKeyUtil.generate('berth-backups');
    const dir = mkdtempSync(join(tmpdir(), 'berth-key-'));
    try {
      const file = join(dir, 'id');
      writeFileSync(file, privateKey, { mode: 0o600 });
      const derived = execFileSync('ssh-keygen', ['-y', '-f', file]).toString().trim();
      expect(derived.split(' ').slice(0, 2)).toEqual(publicKey.split(' ').slice(0, 2));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fingerprints a known_hosts line', () => {
    const { publicKey } = SshKeyUtil.generate('x');
    expect(SshKeyUtil.fingerprint(`[example]:22 ${publicKey}`)).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);
    expect(SshKeyUtil.fingerprint('')).toBeUndefined();
  });
});
