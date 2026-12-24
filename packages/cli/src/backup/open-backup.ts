import { createReadStream, createWriteStream } from 'node:fs';
import { access, open, rename, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import * as age from 'age-encryption';
import { BackupFile, type BackupFileEntry, type BackupManifest } from '@berth/protocol';

/** Decrypts a downloaded backup on this computer. Needs neither the panel nor the server. */
export class OpenBackup {
  /** Writes the plain dump next to the file, or to `out`, and returns its path. */
  static async run(path: string, password: string, out?: string): Promise<string> {
    const handle = await open(path, 'r');
    try {
      const read = async (offset: number, length: number) => {
        const { bytesRead, buffer } = await handle.read(Buffer.alloc(length), 0, length, offset);
        return new Uint8Array(buffer.subarray(0, bytesRead));
      };
      const parts = await BackupFile.parts(read);
      const text = async (entry: BackupFileEntry) => Buffer.from(await read(entry.offset, entry.size)).toString('utf8');
      const manifest = JSON.parse(await text(parts.manifest)) as BackupManifest;
      const identity = await OpenBackup.unlock(await text(parts.key), password);

      const target = out ?? join(dirname(path), BackupFile.plainName(basename(path), manifest));
      if (await OpenBackup.exists(target)) throw new Error(`${target} already exists. Choose another with --out`);

      const data = createReadStream(path, { start: parts.data.offset, end: parts.data.offset + parts.data.size - 1 });
      const decrypter = new age.Decrypter();
      decrypter.addIdentity(identity);
      const plain = await decrypter.decrypt(Readable.toWeb(data) as ReadableStream<Uint8Array>);
      // A truncated or altered file fails part way through: never leave half a dump under the real name.
      const partial = `${target}.partial`;
      try {
        await pipeline(plain, Writable.toWeb(createWriteStream(partial, { mode: 0o600 })));
        await rename(partial, target);
      } catch (error) {
        await rm(partial, { force: true });
        throw error;
      }
      return target;
    } finally {
      await handle.close();
    }
  }

  private static async unlock(lockedKey: string, password: string): Promise<string> {
    const unlocker = new age.Decrypter();
    unlocker.addPassphrase(password);
    try {
      return await unlocker.decrypt(age.armor.decode(lockedKey), 'text');
    } catch {
      throw new Error('Wrong backup password');
    }
  }

  private static async exists(path: string): Promise<boolean> {
    return access(path).then(
      () => true,
      () => false,
    );
  }
}
