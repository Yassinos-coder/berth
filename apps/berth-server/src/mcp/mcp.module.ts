import { Module } from '@nestjs/common';
import { ApiTokensModule } from '../api-tokens/api-tokens.module';
import { OAuthModule } from '../oauth/oauth.module';
import { McpController } from './mcp.controller';
import { McpService } from './mcp.service';

@Module({
  imports: [ApiTokensModule, OAuthModule],
  controllers: [McpController],
  providers: [McpService],
})
export class McpModule {}
