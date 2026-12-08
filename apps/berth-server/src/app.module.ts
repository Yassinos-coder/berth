import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ShieldModule } from 'nestjs-shield';
import configuration from './config/configuration';
import { ShieldClientKey } from './common/utils/shield-client-key.util';
import { PrismaModule } from './prisma/prisma.module';
import { CryptoModule } from './common/crypto/crypto.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { CsrfGuard } from './common/guards/csrf.guard';
import { FleetModule } from './domains/fleet.module';
import { DeliveryModule } from './domains/delivery.module';
import { EdgeModule } from './domains/edge.module';
import { OperationsModule } from './domains/operations.module';
import { AccessModule } from './domains/access.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../../.env'],
      load: [configuration],
    }),
    ShieldModule.forRootAsync({
      inject: [ConfigService],
      // The shield types the factory's arguments as unknown.
      useFactory: (...args: unknown[]) => {
        const config = args[0] as ConfigService;
        const redisUrl = config.get<string>('redisUrl');
        const jwtSecret = config.get<string>('jwtSecret') ?? '';
        return {
          // Redis keeps counters and bans across restarts. If it goes down the
          // shield keeps counting in memory instead of failing requests.
          storage: redisUrl ? { type: 'redis' as const, url: redisUrl, keyPrefix: 'berth' } : 'memory',
          // Signed-in users are counted per user and never rate-limited, so
          // they can never collect the rejections that lead to an auto-ban.
          ipResolver: (req) => ShieldClientKey.resolve(req, jwtSecret),
          rateLimit: {
            algorithm: 'token-bucket' as const,
            limit: 120,
            ttl: 60_000,
            skip: (req) => ShieldClientKey.isSignedIn(req, jwtSecret),
          },
          autoBan: {
            threshold: 20,
            window: 60_000,
            banDuration: 5 * 60_000,
            escalate: true,
            maxBanDuration: 60 * 60_000,
          },
          payload: { maxBodyBytes: 1_000_000 },
        };
      },
    }),
    PrismaModule,
    CryptoModule,
    FleetModule,
    DeliveryModule,
    EdgeModule,
    OperationsModule,
    AccessModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
