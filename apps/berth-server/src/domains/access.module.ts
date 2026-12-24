import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TeamModule } from '../team/team.module';
import { ApiTokensModule } from '../api-tokens/api-tokens.module';
import { ConnectModule } from '../connect/connect.module';
import { OAuthModule } from '../oauth/oauth.module';
import { McpModule } from '../mcp/mcp.module';
import { OpenApiModule } from '../openapi/openapi.module';
import { SsoModule } from '../sso/sso.module';

@Module({
  imports: [AuthModule, TeamModule, ApiTokensModule, ConnectModule, OAuthModule, McpModule, OpenApiModule, SsoModule],
  exports: [AuthModule, TeamModule, ApiTokensModule, ConnectModule, OAuthModule, McpModule, OpenApiModule, SsoModule],
})
export class AccessModule {}
