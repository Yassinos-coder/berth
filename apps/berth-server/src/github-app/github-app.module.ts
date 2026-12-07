import { forwardRef, Module } from '@nestjs/common';
import { GithubAppController } from './github-app.controller';
import { GithubWebhookController } from './github-webhook.controller';
import { GithubAppService } from './github-app.service';
import { GithubInstallationRepository } from './github-installation.repository';
import { GithubAppRepository } from './github-app.repository';
import { AgentGatewayModule } from '../agent-gateway/agent-gateway.module';
import { PreviewsModule } from '../previews/previews.module';
import { ConfigAsCodeModule } from '../config-as-code/config-as-code.module';

@Module({
  imports: [forwardRef(() => AgentGatewayModule), PreviewsModule, forwardRef(() => ConfigAsCodeModule)],
  controllers: [GithubAppController, GithubWebhookController],
  providers: [GithubAppService, GithubInstallationRepository, GithubAppRepository],
  exports: [GithubAppService],
})
export class GithubAppModule {}
