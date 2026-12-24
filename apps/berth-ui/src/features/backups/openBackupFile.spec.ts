import { describe, expect, it } from 'vitest';
import * as age from 'age-encryption';
import { openBackupFile } from '@/features/backups/openBackupFile';

/** One ustar entry: a 512-byte header and the data padded to the next block. */
function entry(name: string, data: Uint8Array): Uint8Array[] {
  const header = new Uint8Array(512);
  const text = new TextEncoder();
  header.set(text.encode(name), 0);
  header.set(text.encode(data.length.toString(8).padStart(11, '0')), 124);
  header.set(text.encode('0'), 156);
  header.set(text.encode('ustar'), 257);
  return [header, data, new Uint8Array((512 - (data.length % 512)) % 512)];
}

async function bundle(password: string, dump: string): Promise<File> {
  const identity = await age.generateHybridIdentity();
  const locker = new age.Encrypter();
  locker.setScryptWorkFactor(10);
  locker.setPassphrase(password);
  const sealer = new age.Encrypter();
  sealer.addRecipient(await age.identityToRecipient(identity));
  const zipped = new Response(new Blob([dump]).stream().pipeThrough(new CompressionStream('gzip')));
  const parts = [
    ...entry('manifest.json', new TextEncoder().encode(JSON.stringify({ berth: 1, engine: 'postgres', format: 'native' }))),
    ...entry('key.age', new TextEncoder().encode(age.armor.encode(await locker.encrypt(identity)))),
    ...entry('data.age', await sealer.encrypt(new Uint8Array(await zipped.arrayBuffer()))),
    new Uint8Array(1024),
  ];
  return new File(parts as BlobPart[], 'orders-db.berth.tar');
}

describe('openBackupFile', () => {
  it('turns a downloaded bundle back into the dump', async () => {
    const opened = await openBackupFile(await bundle('correct horse battery', 'SELECT 1;'), 'correct horse battery');
    const plain = new Response(opened.blob.stream().pipeThrough(new DecompressionStream('gzip')));

    expect(await plain.text()).toBe('SELECT 1;');
    expect(opened.name).toBe('orders-db.sql.gz');
  });

  it('says when the password is wrong', async () => {
    const file = await bundle('correct horse battery', 'SELECT 1;');
    await expect(openBackupFile(file, 'not the password')).rejects.toThrow('Wrong backup password');
  });
});
