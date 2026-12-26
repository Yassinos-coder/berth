import type { ShieldConfig } from 'nestjs-shield';
import { ShieldClientKey } from './shield-client-key.util';

export class ShieldOptionsUtil {
  static create(redisUrl: string | undefined, jwtSecret: string): ShieldConfig {
    return {
      // Redis keeps counters and bans across restarts. If it goes down the
      // shield keeps counting in memory instead of failing requests.
      storage: redisUrl ? { type: 'redis', url: redisUrl, keyPrefix: 'berth' } : 'memory',
      // Signed-in users are counted per user and never rate-limited, so
      // they can never collect the rejections that lead to an auto-ban.
      ipResolver: (req) => ShieldClientKey.resolve(req, jwtSecret),
      rateLimit: {
        algorithm: 'token-bucket',
        limit: 120,
        ttl: 60_000,
        skip: (req) => ShieldClientKey.isSignedIn(req, jwtSecret),
      },
      autoBan: {
        // The shield no longer counts rate-limit refusals unless asked, which
        // would slow password guessing down but never ban it.
        on: ['user-agent', 'probe', 'blacklist', 'rate-limit'],
        threshold: 20,
        window: 60_000,
        banDuration: 5 * 60_000,
        escalate: true,
        maxBanDuration: 60 * 60_000,
      },
      payload: { maxBodyBytes: 1_000_000 },
    };
  }
}
