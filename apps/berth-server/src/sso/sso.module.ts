import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ActivityModule } from '../activity/activity.module';
import { SsoController } from './controllers/sso.controller';
import { SsoService } from './services/sso.service';
import { SsoSignInService } from './services/sso-sign-in.service';
import { OidcClientService } from './services/oidc-client.service';
import { SsoRepository } from './repositories/sso.repository';

@Module({
  imports: [AuthModule, ActivityModule],
  controllers: [SsoController],
  providers: [SsoService, SsoSignInService, OidcClientService, SsoRepository],
})
export class SsoModule {}
