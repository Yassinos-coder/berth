import { BadRequestException } from '@nestjs/common';
import * as age from 'age-encryption';

/**
 * The backup key is an age post-quantum identity. Only its public half is kept in the clear; the
 * private half is stored locked with the backup password, which Berth never keeps.
 */
export class BackupKeyUtil {
  static async generate(password: string): Promise<{ recipient: string; lockedKey: string }> {
    const identity = await age.generateHybridIdentity();
    return {
      recipient: await age.identityToRecipient(identity),
      lockedKey: await BackupKeyUtil.lock(identity, password),
    };
  }

  static async lock(identity: string, password: string): Promise<string> {
    const encrypter = new age.Encrypter();
    encrypter.setPassphrase(password);
    return age.armor.encode(await encrypter.encrypt(identity));
  }

  /** The private key, or null when the password does not open this one. */
  static async tryUnlock(lockedKey: string, password: string): Promise<string | null> {
    try {
      const decrypter = new age.Decrypter();
      decrypter.addPassphrase(password);
      return await decrypter.decrypt(age.armor.decode(lockedKey), 'text');
    } catch {
      return null;
    }
  }

  static async unlock(lockedKey: string, password: string): Promise<string> {
    const identity = await BackupKeyUtil.tryUnlock(lockedKey, password);
    if (identity === null) throw new BadRequestException('Wrong backup password');
    return identity;
  }
}
