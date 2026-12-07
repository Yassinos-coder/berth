import { forwardRef, Module } from '@nestjs/common';
import { GithubAppModule } from '../github-app/github-app.module';
import { AgentGatewayModule } from '../agent-gateway/agent-gateway.module';
import { ActivityModule } from '../activity/activity.module';
import { ServiceRepository } from '../services/repositories/service.repository';
import { ConfigController } from './controllers/config.controller';
import { ServiceConfigController } from './controllers/service-config.controller';
import { ConfigStackRepository } from './repositories/config-stack.repository';
import { ConfigApplyService } from './services/config-apply.service';
import { ConfigSourceService } from './services/config-source.service';
import { ConfigSyncService } from './services/config-sync.service';
import { ConfigServiceCreator } from './services/config-service.creator';
import { ConfigStacksService } from './services/config-stacks.service';
import { ServiceConfigService } from './services/service-config.service';

/**
 * berth.json config as code. ServicesModule and GithubAppModule both depend
 * on this module, so it never imports ServicesModule: it keeps its own
 * stateless ServiceRepository and reaches ServicesService through ModuleRef.
 */
@Module({
  imports: [forwardRef(() => GithubAppModule), forwardRef(() => AgentGatewayModule), ActivityModule],
  controllers: [ConfigController, ServiceConfigController],
  providers: [
    ServiceRepository,
    ConfigStackRepository,
    ConfigApplyService,
    ConfigSourceService,
    ConfigSyncService,
    ConfigServiceCreator,
    ConfigStacksService,
    ServiceConfigService,
  ],
  exports: [ConfigApplyService, ConfigSyncService, ConfigStackRepository],
})
export class ConfigAsCodeModule {}
