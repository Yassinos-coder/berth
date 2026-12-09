import { createHash, timingSafeEqual } from 'node:crypto';

// RFC 7636 section 4.1: 43-128 characters from the unreserved set.
const VERIFIER_PATTERN = /^[A-Za-z0-9\-._~]{43,128}$/;
const CHALLENGE_PATTERN = /^[A-Za-z0-9\-_]{43}$/;

export class PkceUtil {
  static isValidChallenge(challenge: string): boolean {
    return CHALLENGE_PATTERN.test(challenge);
  }

  /** S256 only: `plain` would let anyone who sees the authorize URL redeem the code. */
  static verify(verifier: string, challenge: string): boolean {
    if (!VERIFIER_PATTERN.test(verifier)) return false;
    const expected = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
    const actual = Buffer.from(challenge);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }
}
