import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';

/** OpenSSH-format ed25519 keys: the `sftp` client does not read the PEM Node exports. */
export class SshKeyUtil {
  static generate(comment: string): { privateKey: string; publicKey: string } {
    const pair = generateKeyPairSync('ed25519');
    const publicRaw = pair.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
    const seed = pair.privateKey.export({ type: 'pkcs8', format: 'der' }).subarray(-32);
    const blob = Buffer.concat([SshKeyUtil.str('ssh-ed25519'), SshKeyUtil.str(publicRaw)]);
    const check = randomBytes(4);
    const body = Buffer.concat([
      check,
      check,
      blob,
      SshKeyUtil.str(Buffer.concat([seed, publicRaw])),
      SshKeyUtil.str(comment),
    ]);
    const padding = Buffer.from(Array.from({ length: (8 - (body.length % 8)) % 8 }, (_, i) => i + 1));
    const file = Buffer.concat([
      Buffer.from('openssh-key-v1\0'),
      SshKeyUtil.str('none'),
      SshKeyUtil.str('none'),
      SshKeyUtil.str(''),
      SshKeyUtil.uint32(1),
      SshKeyUtil.str(blob),
      SshKeyUtil.str(Buffer.concat([body, padding])),
    ]);
    const lines = file.toString('base64').match(/.{1,70}/g) ?? [];
    return {
      privateKey: ['-----BEGIN OPENSSH PRIVATE KEY-----', ...lines, '-----END OPENSSH PRIVATE KEY-----', ''].join('\n'),
      publicKey: `ssh-ed25519 ${blob.toString('base64')} ${comment}`,
    };
  }

  /** `SHA256:...` of a `known_hosts` line, as `ssh` prints it. */
  static fingerprint(knownHosts: string): string | undefined {
    const key = knownHosts.trim().split(/\s+/)[2];
    if (!key) return undefined;
    return `SHA256:${createHash('sha256').update(Buffer.from(key, 'base64')).digest('base64').replace(/=+$/, '')}`;
  }

  private static uint32(value: number): Buffer {
    const buffer = Buffer.alloc(4);
    buffer.writeUInt32BE(value);
    return buffer;
  }

  private static str(value: string | Buffer): Buffer {
    const bytes = Buffer.from(value);
    return Buffer.concat([SshKeyUtil.uint32(bytes.length), bytes]);
  }
}
