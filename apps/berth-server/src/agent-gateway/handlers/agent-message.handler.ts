import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ActivityKind,
  AgentStatus,
  BackupStatus,
  DeploymentStatus,
  ServiceState,
} from '@prisma/client';
import type { AgentToPanel, FailedApply, ServerSpecs } from '@berth/protocol';
import { PrismaService } from '../../prisma/prisma.service';
import { TelemetryBuffer } from '../buffers/telemetry-buffer.service';
import type { AppConfig } from '../../config/configuration';
import { SmartResourceService } from '../resources/smart-resource.service';
import { ActivityService } from '../../activity/activity.service';
import { NotificationsService } from '../../notifications/services/notifications.service';
import { ExecSessionService } from '../exec/exec-session.service';
import { MetricsRecorderService } from '../../metrics/services/metrics-recorder.service';
import { CertificateRenewalService } from '../pki/certificate-renewal.service';
import { AutoRollbackService } from '../rollback/auto-rollback.service';
import { VolumeUsageService } from '../volumes/volume-usage.service';
import { EdgeTrafficService } from '../../metrics/services/edge-traffic.service';
import { PendingDeployment } from './pending-deployment.util';
import { BuildMarker } from '../buffers/build-marker.util';
import { ServiceOwnership } from './service-ownership';

@Injectable()
export class AgentMessageHandler {
  private readonly logger = new Logger(AgentMessageHandler.name);
  private readonly ownership = new ServiceOwnership(async (serviceId) => {
    const service = await this.prisma.service.findUnique({ where: { id: serviceId }, select: { serverId: true } });
    return service?.serverId ?? null;
  });

  constructor(
    private readonly prisma: PrismaService,
    private readonly telemetry: TelemetryBuffer,
    private readonly config: ConfigService<AppConfig, true>,
    private readonly smartResources: SmartResourceService,
    private readonly activityService: ActivityService,
    private readonly notifications: NotificationsService,
    private readonly exec: ExecSessionService,
    private readonly metricsRecorder: MetricsRecorderService,
    private readonly certificateRenewal: CertificateRenewalService,
    private readonly autoRollback: AutoRollbackService,
    private readonly volumeUsage: VolumeUsageService,
    private readonly edgeTraffic: EdgeTrafficService,
  ) {}

  async handle(serverId: string, message: AgentToPanel): Promise<void> {
    if ('serviceId' in message && !(await this.ownership.owns(serverId, message.serviceId))) return;

    switch (message.type) {
      case 'Enrolled':
        await this.onEnrolled(serverId, message.serverSpecs);
        return;
      case 'CertificateRenewal':
        await this.certificateRenewal.issue(serverId, message.csr);
        return;
      case 'ServiceStatus':
        await this.onServiceStatus(serverId, message.serviceId, message.state, message.deployed, message.revision);
        return;
      case 'LogChunk':
        this.telemetry.appendLog(message.serviceId, {
          id: `${message.ts}-${randomSuffix()}`,
          ts: message.ts,
          stream: 'stdout',
          line: message.line,
        });
        return;
      case 'BuildProgress':
        this.telemetry.appendLog(message.serviceId, {
          id: `${Date.now()}-${randomSuffix()}`,
          ts: Date.now(),
          stream: 'build',
          line: message.logChunk,
        });
        if (BuildMarker.isStart(message.logChunk)) await this.markBuilding(message.serviceId);
        return;
      case 'Metrics':
        this.telemetry.appendMetric(message.serviceId, {
          ts: Date.now(),
          cpuPct: message.cpuPct,
          memMb: message.memMb,
          netRxMb: message.netRxMb,
          netTxMb: message.netTxMb,
        });
        this.metricsRecorder.record(message.serviceId, {
          cpuPct: message.cpuPct,
          memMb: message.memMb,
          netRxMb: message.netRxMb,
          netTxMb: message.netTxMb,
        });
        await this.smartResources.observe(message.serviceId, message.memMb);
        return;
      case 'EdgeStats':
        await this.edgeTraffic.record(serverId, message.entries);
        return;
      case 'VolumeUsage':
        await this.volumeUsage.record(serverId, message.volumes);
        return;
      case 'HostUsage':
        await this.prisma.server.updateMany({
          where: { id: serverId },
          data: {
            diskUsedGb: message.diskUsedGb,
            diskGb: Math.round(message.diskTotalGb),
          },
        });
        await this.metricsRecorder.observeHostDisk(
          serverId,
          message.diskUsedGb,
          message.diskTotalGb,
        );
        return;
      case 'ReconcileResult':
        await this.onReconcileResult(serverId, message.applied, message.failed, message.revisions ?? {});
        return;
      case 'BackupResult':
        await this.onBackupResult(serverId, message);
        return;
      case 'RestoreResult':
        await this.onRestoreResult(message);
        return;
      case 'ExecOutput':
      case 'ExecExit':
        this.exec.handle(message);
        return;
    }
  }

  // A reconcile is the only authoritative word on whether a pending deployment
  // made it out: `applied` lists every service the agent brought to the desired
  // state, `failed` every one it could not, with the reason. Settling from here
  // rather than from a ServiceStatus flag fixes two things. A build that failed
  // now reports WHY instead of a generic notice, and a deploy whose status
  // events were lost — the socket dropping mid-build discards the whole batch,
  // since they are only sent once the entire reconcile finishes — is no longer
  // recorded as failed when the following reconcile finds the new image already
  // serving and correctly reports it as needing no work.
  private async onReconcileResult(
    serverId: string,
    applied: string[],
    failed: FailedApply[],
    revisions: Record<string, string>,
  ): Promise<void> {
    if (failed.length > 0) {
      this.logger.warn(
        `reconcile on ${serverId} reported ${failed.length} failure(s): ${failed
          .map((item) => `${item.serviceId}: ${item.reason}`)
          .join('; ')}`,
      );
    }

    const reasons = new Map(failed.map((item) => [item.serviceId, item.reason]));

    for (const serviceId of new Set([...applied, ...reasons.keys()])) {
      const service = await this.prisma.service.findFirst({
        where: { id: serviceId, serverId },
        select: { orgId: true, name: true },
      });
      if (!service) continue;

      const deployment = await this.pendingDeployment(serviceId, revisions[serviceId]);
      if (!deployment) continue;

      const reason = reasons.get(serviceId);
      const durationSeconds = Math.max(0, Math.round((Date.now() - deployment.createdAt.getTime()) / 1000));

      await this.prisma.deployment.update({
        where: { id: deployment.id },
        data: {
          status: reason ? DeploymentStatus.failed : DeploymentStatus.live,
          durationSeconds,
        },
      });
      await this.cancelSuperseded(serviceId, deployment.createdAt);
      await this.notifications.notify(service.orgId, {
        type: reason ? 'deployment.failed' : 'deployment.succeeded',
        title: reason ? `Deploy failed for ${service.name}` : `Deployed ${service.name}`,
        detail: reason
          ? `${service.name} did not deploy; the previous version is still serving. ${reason}`
          : `Live after ${durationSeconds}s`,
        severity: reason ? 'error' : 'info',
      });
    }
  }

  private async onBackupResult(
    serverId: string,
    message: Extract<AgentToPanel, { type: 'BackupResult' }>,
  ): Promise<void> {
    const owned = await this.prisma.backup.findFirst({
      where: { id: message.backupId, service: { serverId } },
      select: { id: true },
    });
    if (!owned) return;
    const backup = await this.prisma.backup.update({
      where: { id: owned.id },
      data: {
        status: message.success ? BackupStatus.success : BackupStatus.failed,
        sizeBytes: message.sizeBytes ? BigInt(message.sizeBytes) : undefined,
        errorMessage: message.error,
        finishedAt: new Date(),
      },
      include: { service: { select: { name: true } } },
    });
    const title = `Backup ${message.success ? 'completed' : 'failed'} for ${backup.service.name}`;
    const detail = message.success
      ? `${formatBytes(message.sizeBytes)} uploaded`
      : (message.error ?? 'Unknown error');
    await this.activityService.record(backup.orgId, {
      kind: ActivityKind.system,
      title,
      detail,
      actor: 'agent',
    });
    if (!message.success) {
      await this.notifications.notify(backup.orgId, {
        title,
        detail,
        severity: 'error',
      });
    }
  }

  private async onRestoreResult(
    message: Extract<AgentToPanel, { type: 'RestoreResult' }>,
  ): Promise<void> {
    const service = await this.prisma.service.findUnique({
      where: { id: message.serviceId },
      select: { orgId: true, name: true },
    });
    if (!service) return;
    const title = `Restore ${message.success ? 'completed' : 'failed'} for ${service.name}`;
    const detail = message.success
      ? 'Restore finished successfully.'
      : (message.error ?? 'Unknown error');
    await this.activityService.record(service.orgId, {
      kind: ActivityKind.system,
      title,
      detail,
      actor: 'agent',
    });
    await this.notifications.notify(service.orgId, {
      title,
      detail,
      severity: message.success ? 'info' : 'error',
    });
  }

  private async onEnrolled(
    serverId: string,
    specs: ServerSpecs,
  ): Promise<void> {
    const localHostname = this.config.get('localHostname', { infer: true });
    const isPanelHost = Boolean(
      localHostname && specs.hostname === localHostname,
    );
    await this.prisma.server.updateMany({
      where: { id: serverId },
      data: {
        status: AgentStatus.online,
        os: specs.os,
        cpuCores: specs.cpuCores,
        memoryMb: specs.memoryMb,
        diskGb: specs.diskGb,
        lastSeenAt: new Date(),
        ...(isPanelHost ? { isLocal: true } : {}),
      },
    });
  }

  private async onServiceStatus(
    serverId: string,
    serviceId: string,
    state: string,
    deployed: boolean,
    revision?: string,
  ): Promise<void> {
    // `deployed` means this reconcile cut traffic over to a new container, so
    // the old container's output no longer belongs in the live log.
    if (deployed) this.telemetry.clearRuntimeLogs(serviceId);
    await this.prisma.service.updateMany({
      where: { id: serviceId, serverId },
      data: { state: state as ServiceState },
    });
    if (state === ServiceState.running || state === ServiceState.crashed) {
      const service = await this.prisma.service.findUnique({
        where: { id: serviceId },
        select: { orgId: true, name: true },
      });
      if (!service) return;

      const deployment = await this.pendingDeployment(serviceId, revision);
      const isRunning = state === ServiceState.running;

      if (deployment) {
        // `deployed` is only true when THIS reconcile actually cut traffic over
        // to a newly built/pulled image, so it is enough to settle a deployment
        // as live. The negative is ambiguous — the agent sends `deployed: false`
        // both for a failed build AND for "nothing to do, the container already
        // matches the spec" — so it cannot settle anything on its own. Leave the
        // deployment pending and let ReconcileResult, which knows which services
        // actually failed and why, deliver the verdict.
        if (!deployed) return;

        const durationSeconds = Math.max(0, Math.round((Date.now() - deployment.createdAt.getTime()) / 1000));
        await this.prisma.deployment.update({
          where: { id: deployment.id },
          data: { status: DeploymentStatus.live, durationSeconds },
        });
        await this.cancelSuperseded(serviceId, deployment.createdAt);
        await this.notifications.notify(service.orgId, {
          type: 'deployment.succeeded',
          title: `Deployed ${service.name}`,
          detail: `Live after ${durationSeconds}s`,
          severity: 'info',
        });
      } else if (!isRunning) {
        await this.notifications.notify(service.orgId, {
          type: 'service.crashed',
          title: `${service.name} crashed`,
          detail: `${service.name} stopped unexpectedly and is not running.`,
          severity: 'error',
        });
        await this.autoRollback.onCrash(serviceId).catch((error) =>
          this.logger.error(`auto-rollback failed for ${serviceId}`, error),
        );
      }
    }
  }

  private async markBuilding(serviceId: string): Promise<void> {
    await this.prisma.deployment.updateMany({
      where: { serviceId, status: DeploymentStatus.queued },
      data: { status: DeploymentStatus.building },
    });
  }

  // A reconcile builds the newest commit only, so a deployment queued for an
  // older commit is never built or settled once a later one has been. Left
  // alone it stays queued or building forever and the service shows a deploy
  // in progress that will never finish.
  private async cancelSuperseded(serviceId: string, settledCreatedAt: Date): Promise<void> {
    await this.prisma.deployment.updateMany({
      where: {
        serviceId,
        createdAt: { lt: settledCreatedAt },
        status: { in: [DeploymentStatus.queued, DeploymentStatus.building, DeploymentStatus.deploying] },
      },
      data: { status: DeploymentStatus.canceled },
    });
  }

  // The newest pending deployment is not always the one a reconcile built: a
  // reconcile already in flight can report after a push queued a newer commit.
  // The agent says which revision it applied, so settle that commit's row.
  private async pendingDeployment(serviceId: string, revision?: string) {
    const pending = await this.prisma.deployment.findMany({
      where: {
        serviceId,
        status: { in: [DeploymentStatus.queued, DeploymentStatus.building, DeploymentStatus.deploying] },
      },
      orderBy: { createdAt: 'desc' },
    });
    return PendingDeployment.pick(pending, revision);
  }
}

function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 8);
}

function formatBytes(bytes: number | undefined): string {
  if (!bytes) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
