import { Module } from '@nestjs/common';
import { AgentGatewayModule } from '../agent-gateway/agent-gateway.module';
import { ProxyHostsModule } from '../proxy-hosts/proxy-hosts.module';
import { IncidentsController } from './controllers/incidents.controller';
import { PublicStatusController } from './controllers/public-status.controller';
import { StatusPagesController } from './controllers/status-pages.controller';
import { IncidentRepository } from './repositories/incident.repository';
import { StatusPageRepository } from './repositories/status-page.repository';
import { UptimeRepository } from './repositories/uptime.repository';
import { IncidentsService } from './services/incidents.service';
import { PublicStatusService } from './services/public-status.service';
import { StatusPagesService } from './services/status-pages.service';
import { UptimeRecorderService } from './services/uptime-recorder.service';

@Module({
  imports: [AgentGatewayModule, ProxyHostsModule],
  controllers: [StatusPagesController, IncidentsController, PublicStatusController],
  providers: [
    StatusPageRepository,
    IncidentRepository,
    UptimeRepository,
    StatusPagesService,
    IncidentsService,
    PublicStatusService,
    UptimeRecorderService,
  ],
})
export class StatusPagesModule {}
