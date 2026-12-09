import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PkceUtil } from './pkce.util';

const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const challenge = createHash('sha256').update(verifier).digest('base64url');

describe('PkceUtil', () => {
  it('accepts the matching verifier', () => {
    expect(PkceUtil.verify(verifier, challenge)).toBe(true);
  });

  it('rejects a different verifier', () => {
    expect(PkceUtil.verify(`${verifier.slice(0, -1)}A`, challenge)).toBe(false);
  });

  it('rejects the challenge used as its own verifier (plain method)', () => {
    expect(PkceUtil.verify(challenge, challenge)).toBe(false);
  });

  it('rejects verifiers outside the allowed shape', () => {
    expect(PkceUtil.verify('short', challenge)).toBe(false);
    expect(PkceUtil.verify(`${verifier}!`, challenge)).toBe(false);
  });

  it('validates challenge shape', () => {
    expect(PkceUtil.isValidChallenge(challenge)).toBe(true);
    expect(PkceUtil.isValidChallenge('abc')).toBe(false);
  });
});
