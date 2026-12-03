import { describe, expect, it } from 'vitest';
import { SetupKeyValidator } from './setup-key.validator';

const KEY = '7f3a-91c2-d84e-0b6f';

describe('SetupKeyValidator', () => {
  it('requires a key when one is configured, and always in production', () => {
    expect(SetupKeyValidator.isRequired(KEY, false)).toBe(true);
    expect(SetupKeyValidator.isRequired('', true)).toBe(true);
    expect(SetupKeyValidator.isRequired('', false)).toBe(false);
  });

  it('accepts the configured key however it was pasted', () => {
    for (const pasted of [KEY, ' 7F3A-91C2-D84E-0B6F\n', '7f3a91c2d84e0b6f']) {
      expect(SetupKeyValidator.error(pasted, KEY, true)).toBeNull();
    }
  });

  it('refuses a missing, wrong or partial key', () => {
    for (const pasted of [undefined, '', '----', '7f3a-91c2-d84e-0b60', '7f3a-91c2']) {
      expect(SetupKeyValidator.error(pasted, KEY, true)).toMatch(/setup key/i);
    }
  });

  it('fails closed in production when no key is configured', () => {
    expect(SetupKeyValidator.error('anything', '', true)).toMatch(/berth-update/);
    expect(SetupKeyValidator.error('', ' - ', true)).toMatch(/berth-update/);
  });

  it('lets local development register without a key', () => {
    expect(SetupKeyValidator.error(undefined, '', false)).toBeNull();
  });
});
