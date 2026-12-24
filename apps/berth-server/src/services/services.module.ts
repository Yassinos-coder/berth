import { GithubAppModule } from '../github-app/github-app.module';
import { forwardRef, Module } from '@nestjs/common';
import { ConfigAsCodeModule } from '../config-as-code/config-as-code.module';
import { ServicesController } from './controllers/services.controller';
import { ServicesService } from './services/services.service';
import { ConnectionService } from './services/connection.service';
import { ReplicaEngineService } from './services/replica-engine.service';
import { ReplicaAutoscalerService } from './services/replica-autoscaler.service';
import { DatabaseConfigService } from './services/database-config.service';
import { ServiceRepository } from './repositories/service.repository';
import { ServiceMoveService } from './services/service-move.service';
import { StorageQuotaService } from './services/storage-quota.service';
import { ServersModule } from '../servers/servers.module';
import { DeploymentsModule } from '../deployments/deployments.module';
import { ActivityModule } from '../activity/activity.module';
import { AgentGatewayModule } from '../agent-gateway/agent-gateway.module';
import { RegistryCredentialsModule } from '../registry-credentials/registry-credentials.module';

@Module({
  imports: [
    ServersModule,
    DeploymentsModule,
    ActivityModule,
    AgentGatewayModule,
    RegistryCredentialsModule,
    GithubAppModule,
    forwardRef(() => ConfigAsCodeModule),
  ],
  controllers: [ServicesController],
  providers: [
    ServicesService,
    ConnectionService,
    ReplicaEngineService,
    ReplicaAutoscalerService,
    ServiceRepository,
    StorageQuotaService,
    ServiceMoveService,
    DatabaseConfigService,
  ],
  exports: [ServicesService, ServiceRepository, ReplicaEngineService, StorageQuotaService],
})
export class ServicesModule {}
