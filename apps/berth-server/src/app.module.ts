import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ShieldModule } from 'nestjs-shield';
import configuration from './config/configuration';
import { ShieldOptionsUtil } from './common/utils/shield-options.util';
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
        return ShieldOptionsUtil.create(config.get<string>('redisUrl'), config.get<string>('jwtSecret') ?? '');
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
