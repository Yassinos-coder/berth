import { forwardRef, Module } from '@nestjs/common';
import { GithubAppModule } from '../github-app/github-app.module';
import { ActivityModule } from '../activity/activity.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PkiModule } from './pki/pki.module';
import { AutoRollbackService } from './rollback/auto-rollback.service';
import { CertificateRenewalService } from './pki/certificate-renewal.service';
import { EnrollmentService } from './pki/enrollment.service';
import { AgentGatewayService } from './gateway/agent-gateway.service';
import { AgentRegistry } from './registry/agent-registry.service';
import { AgentMessageHandler } from './handlers/agent-message.handler';
import { TelemetryBuffer } from './buffers/telemetry-buffer.service';
import { ReconcileRepository } from './reconcile/reconcile.repository';
import { ReconcilePlanner } from './reconcile/reconcile-planner.service';
import { SmartResourceService } from './resources/smart-resource.service';
import { ServerHealthService } from './health/server-health.service';
import { VolumeUsageService } from './volumes/volume-usage.service';
import { AuthModule } from '../auth/auth.module';
import { ExecSessionService } from './exec/exec-session.service';
import { BrowserExecGateway } from './gateway/browser-exec-gateway.service';
import { SourceIntegrationsModule } from '../source-integrations/source-integrations.module';
import { MetricsModule } from '../metrics/metrics.module';

import { LiveModule } from '../live/live.module';
import { AgentEvents } from './events/agent-events.service';
import { AgentRequests } from './requests/agent-requests.service';
import { TransferService } from './transfer/transfer.service';

@Module({
  imports: [PkiModule, forwardRef(() => GithubAppModule), AuthModule, ActivityModule, NotificationsModule, SourceIntegrationsModule, MetricsModule, LiveModule],
  providers: [
    EnrollmentService,
    CertificateRenewalService,
    AutoRollbackService,
    AgentGatewayService,
    AgentRegistry,
    AgentMessageHandler,
    TelemetryBuffer,
    ReconcileRepository,
    ReconcilePlanner,
    SmartResourceService,
    VolumeUsageService,
    ServerHealthService,
    ExecSessionService,
    BrowserExecGateway,
    AgentEvents,
    AgentRequests,
    TransferService,
  ],
  exports: [AgentRegistry, TelemetryBuffer, AgentEvents, AgentRequests, TransferService],
})
export class AgentGatewayModule {}
