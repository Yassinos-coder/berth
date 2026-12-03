import { createHash, timingSafeEqual } from 'node:crypto';

export class SetupKeyValidator {
  /** Production always demands a key, so a missing configuration cannot leave setup open. */
  static isRequired(expected: string, isProduction: boolean): boolean {
    return isProduction || SetupKeyValidator.normalize(expected) !== '';
  }

  static error(provided: string | undefined, expected: string, isProduction: boolean): string | null {
    if (!SetupKeyValidator.isRequired(expected, isProduction)) return null;
    if (!SetupKeyValidator.normalize(expected)) {
      return 'This panel has no setup key yet. Run `sudo berth-update` on the server to create one.';
    }
    if (SetupKeyValidator.matches(provided ?? '', expected)) return null;
    return 'Wrong setup key. The installer prints it when it finishes.';
  }

  // Hashing first gives timingSafeEqual equal lengths without leaking the key's length.
  private static matches(provided: string, expected: string): boolean {
    const digest = (value: string) =>
      createHash('sha256').update(SetupKeyValidator.normalize(value)).digest();
    return timingSafeEqual(digest(provided), digest(expected));
  }

  private static normalize(value: string): string {
    return value.replace(/[^a-z0-9]/gi, '').toLowerCase();
  }
}
