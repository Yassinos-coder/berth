import { describe, expect, it, vi } from 'vitest';
import { ProxyAddressCache } from './proxy-address-cache';

describe('ProxyAddressCache', () => {
  it('resolves once, then again after a few seconds', async () => {
    let time = 0;
    const resolve = vi.fn().mockResolvedValueOnce(['172.18.0.4']).mockResolvedValue(['172.18.0.8']);
    const cache = new ProxyAddressCache('berth-ui', resolve, () => time);

    await expect(cache.addresses()).resolves.toEqual(['172.18.0.4']);
    await expect(cache.addresses()).resolves.toEqual(['172.18.0.4']);
    time = 6_000;
    await expect(cache.addresses()).resolves.toEqual(['172.18.0.8']);
    expect(resolve).toHaveBeenCalledTimes(2);
  });

  it('trusts nothing when the name does not resolve or is not configured', async () => {
    const resolve = vi.fn().mockRejectedValue(new Error('ENOTFOUND'));
    await expect(new ProxyAddressCache('berth-caddy', resolve).addresses()).resolves.toEqual([]);
    await expect(new ProxyAddressCache('', resolve).addresses()).resolves.toEqual([]);
    expect(resolve).toHaveBeenCalledTimes(1);
  });
});
