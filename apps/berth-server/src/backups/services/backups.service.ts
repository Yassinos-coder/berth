import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ActivityKind, BackupStatus, type Backup } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { AgentRequests } from '../../agent-gateway/requests/agent-requests.service';
import { TransferService } from '../../agent-gateway/transfer/transfer.service';
import { ActivityService } from '../../activity/activity.service';
import { NotificationsService } from '../../notifications/services/notifications.service';
import { BackupRepository } from '../repositories/backup.repository';
import { BackupConfigRepository } from '../repositories/backup-config.repository';
import { BackupPlanService, type Subject } from './backup-plan.service';
import { BackupKeyUtil } from '../utils/backup-key.util';
import { BackupMapper } from '../mappers/backup.mapper';
import type { RestoreBackupDto } from '../dto';
import type { AuthenticatedUser } from '../../common/interfaces';
import type { BackupDto, BackupSubjectDto, RestoreState } from '../interfaces';

const LONG_TIMEOUT_MS = 6 * 60 * 60_000;
const SHORT_TIMEOUT_MS = 30_000;

@Injectable()
export class BackupsService {
  /** Restores in flight or just finished; history is kept in the activity feed. */
  private readonly restores = new Map<string, RestoreState>();

  constructor(
    private readonly repository: BackupRepository,
    private readonly config: BackupConfigRepository,
    private readonly plan: BackupPlanService,
    private readonly requests: AgentRequests,
    private readonly transfers: TransferService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(orgId: string, subject?: string): Promise<BackupDto[]> {
    const [backups, names] = await Promise.all([this.repository.list(orgId, subject), this.destinationNames(orgId)]);
    return backups.map((backup) => this.dto(backup, names));
  }

  /** Everything that holds data, with its schedule and last results. */
  async subjects(orgId: string): Promise<BackupSubjectDto[]> {
    const [services, panel, policies, servers, newest, names] = await Promise.all([
      this.config.services({ orgId }),
      this.plan.panel(orgId),
      this.config.policies(orgId),
      this.config.servers(orgId),
      this.repository.latestBySubject(orgId),
      this.destinationNames(orgId),
    ]);
    const subjects = services
      .map((service) => ({ service, subject: BackupPlanService.ofService(service) }))
      // A stateless app has nothing to back up until someone says it does.
      .filter(
        ({ service, subject }) =>
          subject.suggested.engine !== 'volume' ||
          Boolean(service.volumeName) ||
          policies.some((policy) => policy.subject === subject.subject),
      )
      .map(({ subject }) => subject);
    if (panel) subjects.unshift(panel);

    return subjects.map((subject) => {
      const policy = policies.find((candidate) => candidate.subject === subject.subject);
      const last = newest.latest.find((backup) => backup.subject === subject.subject);
      const good = newest.succeeded.find((backup) => backup.subject === subject.subject);
      return {
        subject: subject.subject,
        name: subject.name,
        serverId: subject.serverId,
        serverName: servers.find((server) => server.id === subject.serverId)?.name ?? '',
        unavailable: this.requests.unavailable(subject.serverId),
        suggested: subject.suggested,
        policy: policy ? BackupMapper.policy(policy) : null,
        lastBackup: last ? this.dto(last, names) : null,
        lastSuccessAt: good?.startedAt.toISOString() ?? null,
      };
    });
  }

  async run(orgId: string, subjectId: string): Promise<{ backupId: string }> {
    const subject = await this.plan.subject(orgId, subjectId);
    const job = await this.plan.job(subject);
    const backupId = randomUUID();
    const problem = this.requests.unavailable(subject.serverId);
    if (problem) throw new BadRequestException(problem);
    this.requests.send(subject.serverId, { kind: 'run', job, backupId });
    return { backupId };
  }

  async checkPassword(orgId: string, id: string, password: string): Promise<void> {
    await this.identity(orgId, await this.find(orgId, id), password);
  }

  /** Starts a restore and returns; the outcome is reported when the agent answers. */
  async restore(user: AuthenticatedUser, id: string, dto: RestoreBackupDto): Promise<void> {
    const backup = await this.find(user.orgId, id);
    if (backup.status !== BackupStatus.success) throw new BadRequestException('Only a successful backup can be restored');
    if (backup.engine === 'panel') {
      throw new BadRequestException('Berth itself is restored from the server, with berth-backup restore');
    }
    if (dto.pointInTime && backup.format !== 'basebackup') {
      throw new BadRequestException('A point in time can only be chosen on a continuous backup');
    }
    if (this.restores.get(id)?.state === 'running') throw new BadRequestException('This restore is already running');

    const subject = await this.plan.subject(user.orgId, dto.targetServiceId ?? backup.subject);
    if (subject.serverId !== backup.serverId) {
      throw new BadRequestException('The backup is on another server. Download it and import it there.');
    }
    const job = await this.plan.job(subject);
    if (job.engine !== backup.engine) {
      throw new BadRequestException(`This is a ${backup.engine} backup and ${subject.name} is ${job.engine}`);
    }
    const identity = await this.identity(user.orgId, backup, dto.password);
    const problem = this.requests.unavailable(subject.serverId);
    if (problem) throw new BadRequestException(problem);

    const state: RestoreState = { state: 'running', startedAt: new Date().toISOString() };
    this.restores.set(id, state);
    void this.requests
      .request(
        subject.serverId,
        {
          kind: 'restore',
          backupId: id,
          identity,
          target: {
            serviceId: subject.subject,
            serviceName: subject.name,
            containerName: subject.containerName,
            engine: job.engine,
            port: job.port,
          },
          safety: job,
          pointInTime: dto.pointInTime,
        },
        LONG_TIMEOUT_MS,
      )
      .then(() => this.finishRestore(user, subject, state))
      .catch((error: Error) => this.finishRestore(user, subject, state, error.message));
  }

  async remove(orgId: string, id: string): Promise<void> {
    const backup = await this.find(orgId, id);
    await this.requests.request(backup.serverId, { kind: 'delete', backupId: id }, SHORT_TIMEOUT_MS);
    await this.repository.remove(backup.serverId, [id]);
  }

  /** Streams the encrypted file from its server to the browser. */
  async download(orgId: string, id: string, response: Response): Promise<void> {
    const backup = await this.find(orgId, id);
    if (backup.status !== BackupStatus.success) throw new BadRequestException('There is no file for this backup');
    const problem = this.requests.unavailable(backup.serverId);
    if (problem) throw new BadRequestException(problem);

    response.setHeader('Content-Type', 'application/octet-stream');
    response.setHeader('Content-Length', String(backup.sizeBytes));
    response.setHeader('Content-Disposition', `attachment; filename="${backup.fileName.replace(/[^A-Za-z0-9._-]/g, '_')}"`);
    const transfer = this.transfers.expectFromAgent(backup.serverId, response);
    this.requests
      .request(backup.serverId, { kind: 'send', backupId: id, ticket: transfer.ticket }, LONG_TIMEOUT_MS)
      .catch((error: Error) => this.transfers.cancel(transfer.ticket, error.message));
    try {
      await transfer.finished;
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      response.removeHeader('Content-Disposition');
      response.removeHeader('Content-Length');
      throw new BadRequestException((error as Error).message);
    }
  }

  /** Streams an uploaded file to the server of `subject`, which encrypts it if it is not already. */
  async import(
    orgId: string,
    subjectId: string,
    fileName: string,
    upload: Request,
  ): Promise<{ backupId: string; encrypted: boolean }> {
    if (!upload.is('application/octet-stream')) throw new BadRequestException('Send the file as application/octet-stream');
    const subject = await this.plan.subject(orgId, subjectId);
    const job = await this.plan.job(subject);
    const problem = this.requests.unavailable(subject.serverId);
    if (problem) throw new BadRequestException(problem);

    const transfer = this.transfers.offerToAgent(subject.serverId, upload);
    const result = (await this.requests.request(
      subject.serverId,
      { kind: 'receive', ticket: transfer.ticket, backupId: randomUUID(), job, fileName },
      LONG_TIMEOUT_MS,
    )) as { backupId: string; encrypted: boolean };
    return { backupId: result.backupId, encrypted: result.encrypted };
  }

  private async finishRestore(user: AuthenticatedUser, subject: Subject, state: RestoreState, error?: string): Promise<void> {
    state.state = error ? 'failed' : 'done';
    state.error = error;
    const title = `Restore ${error ? 'failed' : 'completed'} for ${subject.name}`;
    const detail = error ?? 'The data was restored. A safety backup of what was there before is in the list.';
    await this.activity.record(user.orgId, { kind: ActivityKind.system, title, detail, actor: user.id });
    await this.notifications.notify(user.orgId, {
      type: error ? 'restore.failed' : 'restore.completed',
      title,
      detail,
      severity: error ? 'error' : 'info',
    });
  }

  private async identity(orgId: string, backup: Backup, password: string): Promise<string> {
    // The file's own lock first: an imported file may come from another install. The current one
    // second, for backups made before the password was changed.
    const own = await BackupKeyUtil.tryUnlock(backup.lockedKey, password);
    if (own !== null) return own;
    const current = await this.config.key(orgId);
    return BackupKeyUtil.unlock(current?.lockedKey ?? backup.lockedKey, password);
  }

  private async find(orgId: string, id: string): Promise<Backup> {
    const backup = await this.repository.find(orgId, id);
    if (!backup) throw new NotFoundException('Backup not found');
    return backup;
  }

  private async destinationNames(orgId: string): Promise<Map<string, string>> {
    return new Map((await this.config.destinations(orgId)).map((d) => [d.id, d.name]));
  }

  private dto(backup: Backup, names: Map<string, string>): BackupDto {
    return { ...BackupMapper.toDto(backup, names), restore: this.restores.get(backup.id) };
  }
}
