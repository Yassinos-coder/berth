import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ActivityKind, BackupStatus, type Backup, type Prisma } from '@prisma/client';
import type { BackupRecord } from '@berth/protocol';
import { AgentEvents, type BackupMessage } from '../../agent-gateway/events/agent-events.service';
import { ActivityService } from '../../activity/activity.service';
import { NotificationsService } from '../../notifications/services/notifications.service';
import { BackupRepository } from '../repositories/backup.repository';
import { BackupConfigRepository } from '../repositories/backup-config.repository';
import { BackupRecordValidator } from '../validators/backup-record.validator';
import { BackupPlanService } from './backup-plan.service';
import { PANEL_SUBJECT } from '../interfaces';

/** Old news, such as a full report after the panel was restored, does not raise alerts again. */
const ALERT_WINDOW_MS = 24 * 60 * 60_000;

/** Keeps the panel's list in step with what the agents hold. */
@Injectable()
export class BackupSyncService implements OnModuleInit {
  constructor(
    private readonly events: AgentEvents,
    private readonly repository: BackupRepository,
    private readonly config: BackupConfigRepository,
    private readonly plan: BackupPlanService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.events.onReconciled((serverId) => this.plan.push(serverId));
    this.events.onBackup((serverId, message) => this.handle(serverId, message));
  }

  async handle(serverId: string, message: BackupMessage): Promise<void> {
    if (message.type === 'BackupRemoved') {
      const ids = Array.isArray(message.ids) ? message.ids.filter((id) => typeof id === 'string') : [];
      await this.repository.remove(serverId, ids);
      return;
    }
    const server = await this.config.server(serverId);
    if (!server || !Array.isArray(message.records)) return;
    for (const record of message.records) {
      if (!BackupRecordValidator.isValid(record)) continue;
      await this.apply(server, record);
    }
  }

  private async apply(server: { id: string; orgId: string; isLocal: boolean }, record: BackupRecord): Promise<void> {
    const subject = record.serviceId;
    if (subject === PANEL_SUBJECT && !server.isLocal) return;
    const existing = await this.repository.findById(record.id);
    // A server speaks only for its own backups.
    if (existing && existing.serverId !== server.id) return;
    const service = subject === PANEL_SUBJECT ? null : await this.config.service(server.orgId, subject);

    const saved = await this.repository.save({
      id: record.id,
      orgId: server.orgId,
      serverId: server.id,
      serviceId: service && service.serverId === server.id ? service.id : null,
      subject,
      serviceName: record.serviceName,
      engine: record.engine,
      format: record.format,
      trigger: record.trigger,
      status: record.status as BackupStatus,
      verified: record.verified ?? null,
      sizeBytes: BigInt(record.sizeBytes),
      sha256: record.sha256 ?? null,
      errorMessage: record.error ?? null,
      copies: record.copies as unknown as Prisma.InputJsonValue,
      fileName: record.fileName,
      lockedKey: record.lockedKey,
      startedAt: new Date(record.startedAt),
      finishedAt: record.finishedAt ? new Date(record.finishedAt) : null,
    });
    await this.alert(existing, saved, record);
  }

  private async alert(before: Backup | null, after: Backup, record: BackupRecord): Promise<void> {
    if (after.status === BackupStatus.running) return;
    if (before && before.status !== BackupStatus.running) return;
    if (Date.now() - after.startedAt.getTime() > ALERT_WINDOW_MS) return;

    const failedCopy = record.copies.find((copy) => !copy.ok);
    const problem =
      after.status === BackupStatus.failed
        ? { title: `Backup failed for ${after.serviceName}`, detail: after.errorMessage ?? 'Unknown error' }
        : after.verified === false
          ? { title: `Backup of ${after.serviceName} did not pass its restore test`, detail: after.errorMessage ?? '' }
          : failedCopy
            ? { title: `Backup of ${after.serviceName} was not copied off the server`, detail: failedCopy.error ?? '' }
            : null;
    if (!problem) return;
    await this.activity.record(after.orgId, { kind: ActivityKind.system, ...problem, actor: 'agent' });
    await this.notifications.notify(after.orgId, { type: 'backup.failed', ...problem, severity: 'error' });
  }
}
