import { describe, expect, it, vi } from 'vitest';
import { ServiceOwnership } from './service-ownership';

describe('ServiceOwnership', () => {
  it('accepts only services placed on that server', async () => {
    const lookup = vi.fn().mockResolvedValue('s1');
    const ownership = new ServiceOwnership(lookup);
    expect(await ownership.owns('s1', 'svc')).toBe(true);
    expect(await ownership.owns('s2', 'svc')).toBe(false);
  });

  it('asks the database once for a busy service', async () => {
    const lookup = vi.fn().mockResolvedValue('s1');
    const ownership = new ServiceOwnership(lookup);
    await Promise.all([ownership.owns('s1', 'svc'), ownership.owns('s1', 'svc')]);
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it('looks again after a miss, so a service created later is accepted', async () => {
    const lookup = vi.fn().mockResolvedValueOnce(null).mockResolvedValue('s1');
    const ownership = new ServiceOwnership(lookup);
    expect(await ownership.owns('s1', 'svc')).toBe(false);
    expect(await ownership.owns('s1', 'svc')).toBe(true);
  });

  it('looks again once the answer is stale, so a moved service follows', async () => {
    let now = 0;
    const lookup = vi.fn().mockResolvedValueOnce('s1').mockResolvedValue('s2');
    const ownership = new ServiceOwnership(lookup, () => now);
    expect(await ownership.owns('s1', 'svc')).toBe(true);
    now = 60_000;
    expect(await ownership.owns('s1', 'svc')).toBe(false);
    expect(await ownership.owns('s2', 'svc')).toBe(true);
  });
});
