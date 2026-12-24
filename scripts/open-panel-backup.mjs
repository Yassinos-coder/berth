// Run inside the panel's image by `berth-backup restore`: writes the plain archive of an encrypted
// panel backup to stdout. The password comes from BERTH_BACKUP_PASSWORD.
import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { Readable, Writable } from 'node:stream';
import * as age from 'age-encryption';
import { BackupFile } from '@berth/protocol';

const [path] = process.argv.slice(2);
const handle = await open(path, 'r');
const read = async (offset, length) => {
  const { bytesRead, buffer } = await handle.read(Buffer.alloc(length), 0, length, offset);
  return new Uint8Array(buffer.subarray(0, bytesRead));
};

try {
  const { key, data } = await BackupFile.parts(read);
  const unlocker = new age.Decrypter();
  unlocker.addPassphrase(process.env.BERTH_BACKUP_PASSWORD ?? '');
  const locked = Buffer.from(await read(key.offset, key.size)).toString('utf8');
  const identity = await unlocker.decrypt(age.armor.decode(locked), 'text').catch(() => {
    throw new Error('Wrong backup password');
  });
  const opener = new age.Decrypter();
  opener.addIdentity(identity);
  const sealed = Readable.toWeb(createReadStream(path, { start: data.offset, end: data.offset + data.size - 1 }));
  await (await opener.decrypt(sealed)).pipeTo(Writable.toWeb(process.stdout));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await handle.close();
}
