import { MemoryStorage, ShieldBlockedException, ShieldEngine } from 'nestjs-shield';
import { describe, expect, it } from 'vitest';
import { ShieldOptionsUtil } from './shield-options.util';

describe('ShieldOptionsUtil', () => {
  it('bans an address that keeps hammering the login after it was rate-limited', async () => {
    const engine = new ShieldEngine(ShieldOptionsUtil.create(undefined, 'secret'), new MemoryStorage());
    const attempt = () =>
      engine.run(
        { method: 'POST', url: '/api/auth/login', originalUrl: '/api/auth/login', ip: '203.0.113.9', headers: { 'user-agent': 'Mozilla/5.0' } },
        { setHeader: () => undefined } as never,
      );

    // 120 allowed, then 20 refusals reach the ban threshold.
    for (let i = 0; i < 140; i++) await attempt();

    expect((await attempt()).exception).toBeInstanceOf(ShieldBlockedException);
  });
});
