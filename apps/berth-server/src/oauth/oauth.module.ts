import { Module } from '@nestjs/common';
import { ApiTokensModule } from '../api-tokens/api-tokens.module';
import { OAuthController } from './controllers/oauth.controller';
import { OAuthService } from './services/oauth.service';
import { OAuthRepository } from './repositories/oauth.repository';

@Module({
  imports: [ApiTokensModule],
  controllers: [OAuthController],
  providers: [OAuthService, OAuthRepository],
  exports: [OAuthService],
})
export class OAuthModule {}
