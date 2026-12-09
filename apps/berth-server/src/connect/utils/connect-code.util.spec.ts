import { describe, expect, it } from 'vitest';
import { ConnectCodeUtil } from './connect-code.util';

describe('ConnectCodeUtil', () => {
  it('generates codes that normalize to themselves', () => {
    for (let i = 0; i < 50; i += 1) {
      const code = ConnectCodeUtil.generateUserCode();
      expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      expect(ConnectCodeUtil.normalizeUserCode(code)).toBe(code);
    }
  });

  it('accepts typed variations', () => {
    expect(ConnectCodeUtil.normalizeUserCode('abcd efgh')).toBe('ABCD-EFGH');
    expect(ConnectCodeUtil.normalizeUserCode('abcdefgh')).toBe('ABCD-EFGH');
  });

  it('rejects wrong length and look-alike characters', () => {
    expect(ConnectCodeUtil.normalizeUserCode('ABC')).toBeNull();
    expect(ConnectCodeUtil.normalizeUserCode('ABCD-EFG0')).toBeNull();
    expect(ConnectCodeUtil.normalizeUserCode('ABCD-EFGI')).toBeNull();
  });

  it('makes long unguessable device secrets', () => {
    expect(ConnectCodeUtil.generateDeviceSecret().length).toBeGreaterThanOrEqual(43);
  });
});
