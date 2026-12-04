import { Module } from '@nestjs/common';
import { SystemController } from './controllers/system.controller';
import { SystemService } from './services/system.service';
import { AgentGatewayModule } from '../agent-gateway/agent-gateway.module';
import { PanelHttpService } from './services/panel-http.service';
import { PanelHttpRepository } from './repositories/panel-http.repository';

@Module({
  imports: [AgentGatewayModule],
  controllers: [SystemController],
  providers: [SystemService, PanelHttpService, PanelHttpRepository],
})
export class SystemModule {}
