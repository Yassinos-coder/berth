import { Module } from '@nestjs/common';
import { ApiTokensModule } from '../api-tokens/api-tokens.module';
import { AuthModule } from '../auth/auth.module';
import { LiveGatewayService } from './gateway/live-gateway.service';
import { LiveChangeListener } from './services/live-change-listener.service';
import { LiveHub } from './services/live-hub.service';
import { SocketAuthService } from './services/socket-auth.service';

@Module({
  imports: [AuthModule, ApiTokensModule],
  providers: [LiveHub, SocketAuthService, LiveGatewayService, LiveChangeListener],
  exports: [LiveHub, SocketAuthService],
})
export class LiveModule {}
