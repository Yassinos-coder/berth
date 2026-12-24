import { BackupFile, type BackupManifest } from '@berth/protocol';

/**
 * Decrypts a downloaded backup in the browser. Neither the file nor the password leaves this
 * computer.
 */
export async function openBackupFile(file: File, password: string): Promise<{ name: string; blob: Blob }> {
  const age = await import('age-encryption');
  const parts = await BackupFile.parts(async (offset, length) =>
    new Uint8Array(await file.slice(offset, offset + length).arrayBuffer()),
  );
  const slice = (entry: { offset: number; size: number }) => file.slice(entry.offset, entry.offset + entry.size);
  const manifest = JSON.parse(await slice(parts.manifest).text()) as BackupManifest;

  const unlocker = new age.Decrypter();
  unlocker.addPassphrase(password);
  let identity: string;
  try {
    identity = await unlocker.decrypt(age.armor.decode(await slice(parts.key).text()), 'text');
  } catch {
    throw new Error('Wrong backup password');
  }

  const opener = new age.Decrypter();
  opener.addIdentity(identity);
  const plain = await opener.decrypt(slice(parts.data).stream());
  return { name: BackupFile.plainName(file.name, manifest), blob: await new Response(plain).blob() };
}
