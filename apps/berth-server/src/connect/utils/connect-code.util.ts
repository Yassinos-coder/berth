import { randomBytes, randomInt } from 'node:crypto';

// No 0/O/1/I/L: the code is read off a terminal and typed or compared by eye.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;

export class ConnectCodeUtil {
  /** `ABCD-EFGH`, ~39 bits, valid for ten minutes. */
  static generateUserCode(): string {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i += 1) code += ALPHABET[randomInt(ALPHABET.length)];
    return `${code.slice(0, 4)}-${code.slice(4)}`;
  }

  static generateDeviceSecret(): string {
    return randomBytes(32).toString('base64url');
  }

  /** Accepts what a person types: any case, spaces, a missing dash. Returns null when it cannot be a code. */
  static normalizeUserCode(input: string): string | null {
    const compact = input.toUpperCase().replace(/[\s-]/g, '');
    if (compact.length !== CODE_LENGTH) return null;
    if ([...compact].some((char) => !ALPHABET.includes(char))) return null;
    return `${compact.slice(0, 4)}-${compact.slice(4)}`;
  }
}
