import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import * as age from 'age-encryption';
import { BackupFile } from '@berth/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OpenBackup } from '@/backup/open-backup';

const PASSWORD = 'correct horse battery';

/** One ustar entry: a 512-byte header and the data padded to the next block. */
function entry(name: string, data: Uint8Array): Uint8Array[] {
  const header = Buffer.alloc(512);
  header.write(name, 0);
  header.write(data.length.toString(8).padStart(11, '0'), 124);
  header.write('0', 156);
  header.write('ustar', 257);
  return [header, data, Buffer.alloc((512 - (data.length % 512)) % 512)];
}

async function bundle(dump: string): Promise<Buffer> {
  const identity = await age.generateHybridIdentity();
  const locker = new age.Encrypter();
  locker.setScryptWorkFactor(10);
  locker.setPassphrase(PASSWORD);
  const sealer = new age.Encrypter();
  sealer.addRecipient(await age.identityToRecipient(identity));
  return Buffer.concat([
    ...entry('manifest.json', Buffer.from(JSON.stringify({ berth: 1, engine: 'postgres', format: 'native' }))),
    ...entry('key.age', Buffer.from(age.armor.encode(await locker.encrypt(identity)))),
    ...entry('data.age', await sealer.encrypt(gzipSync(dump))),
    Buffer.alloc(1024),
  ]);
}

describe('OpenBackup', () => {
  let folder: string;
  let file: string;

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'berth-open-'));
    file = join(folder, 'orders-db.berth.tar');
    await writeFile(file, await bundle('SELECT 1;'));
  });

  afterAll(() => rm(folder, { recursive: true, force: true }));

  it('writes the dump next to the backup, and never over an existing file', async () => {
    const target = await OpenBackup.run(file, PASSWORD);

    expect(target).toBe(join(folder, 'orders-db.sql.gz'));
    expect(gunzipSync(await readFile(target)).toString()).toBe('SELECT 1;');
    await expect(OpenBackup.run(file, PASSWORD)).rejects.toThrow('already exists');
  });

  it('refuses a wrong password', async () => {
    await expect(OpenBackup.run(file, 'not the password', join(folder, 'no.gz'))).rejects.toThrow('Wrong backup password');
  });

  it('leaves nothing behind when the file has been altered', async () => {
    const bytes = await readFile(file);
    const { data } = await BackupFile.parts(async (offset, length) => bytes.subarray(offset, offset + length));
    bytes[data.offset + data.size - 1] ^= 1;
    const broken = join(folder, 'broken.berth.tar');
    await writeFile(broken, bytes);

    await expect(OpenBackup.run(broken, PASSWORD)).rejects.toThrow();
    expect((await readdir(folder)).filter((name) => name.startsWith('broken.'))).toEqual(['broken.berth.tar']);
  });
});
