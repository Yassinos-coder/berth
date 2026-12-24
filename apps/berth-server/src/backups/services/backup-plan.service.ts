import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { BackupPolicy } from '@prisma/client';
import type { BackupDestinationSpec, BackupEngine, BackupJob } from '@berth/protocol';
import { SecretCipher } from '../../common/crypto/secret-cipher.service';
import { AgentRequests } from '../../agent-gateway/requests/agent-requests.service';
import { BackupConfigRepository, type SubjectService } from '../repositories/backup-config.repository';
import { BackupEngineValidator } from '../validators/backup-engine.validator';
import { PANEL_SUBJECT } from '../interfaces';

export interface Subject {
  subject: string;
  orgId: string;
  name: string;
  serverId: string;
  containerName: string;
  suggested: { engine: BackupEngine; port: number };
}

const PANEL_CONTAINER = 'berth-postgres';
const DEFAULT_KEEP = { daily: 7, weekly: 4, monthly: 3 };

/** Turns what is stored here into the work an agent carries out. */
@Injectable()
export class BackupPlanService {
  constructor(
    private readonly repository: BackupConfigRepository,
    private readonly cipher: SecretCipher,
    private readonly requests: AgentRequests,
  ) {}

  static ofService(service: SubjectService): Subject {
    return {
      subject: service.id,
      orgId: service.orgId,
      name: service.name,
      serverId: service.serverId,
      containerName: `berth-${service.id}`,
      suggested: BackupEngineValidator.suggest({
        name: service.name,
        templateKind: service.templateKind,
        image: service.image,
        envKeys: service.envVars.map((variable) => variable.key),
        containerPort: service.containerPort,
      }),
    };
  }

  /** Berth itself, if this organization may back it up. */
  async panel(orgId: string): Promise<Subject | null> {
    const local = (await this.repository.servers(orgId)).find((server) => server.isLocal);
    if (!local || !(await this.repository.isFirstOrganization(orgId))) return null;
    return {
      subject: PANEL_SUBJECT,
      orgId,
      name: 'Berth panel',
      serverId: local.id,
      containerName: PANEL_CONTAINER,
      suggested: { engine: 'panel', port: 0 },
    };
  }

  async subject(orgId: string, subject: string): Promise<Subject> {
    if (subject === PANEL_SUBJECT) {
      const panel = await this.panel(orgId);
      if (!panel) throw new NotFoundException('Berth itself cannot be backed up from here');
      return panel;
    }
    const service = await this.repository.service(orgId, subject);
    if (!service) throw new NotFoundException('Service not found');
    return BackupPlanService.ofService(service);
  }

  async job(subject: Subject): Promise<BackupJob> {
    const [key, policy, destinations] = await Promise.all([
      this.repository.key(subject.orgId),
      this.repository.policy(subject.orgId, subject.subject),
      this.destinations(subject.orgId),
    ]);
    if (!key) throw new BadRequestException('Set a backup password first, under Backups');
    return this.build(subject, key, policy, destinations);
  }

  /** Sends a server everything it should be backing up. Replaces what it had. */
  async push(serverId: string): Promise<void> {
    if (this.requests.unavailable(serverId)) return;
    const server = await this.repository.server(serverId);
    if (!server) return;
    const [key, policies, destinations] = await Promise.all([
      this.repository.key(server.orgId),
      this.repository.policies(server.orgId),
      this.destinations(server.orgId),
    ]);
    if (!key) return;
    const services = await this.repository.services({
      orgId: server.orgId,
      serverId,
      id: { in: policies.map((policy) => policy.subject) },
    });
    const subjects = services.map(BackupPlanService.ofService);
    const panel = server.isLocal ? await this.panel(server.orgId) : null;
    if (panel) subjects.push(panel);
    const jobs = subjects.flatMap((subject) => {
      const policy = policies.find((candidate) => candidate.subject === subject.subject);
      return policy ? [this.build(subject, key, policy, destinations)] : [];
    });
    this.requests.send(serverId, { kind: 'plan', jobs });
  }

  async pushAll(orgId: string): Promise<void> {
    const servers = await this.repository.servers(orgId);
    await Promise.all(servers.map((server) => this.push(server.id)));
  }

  async destinations(orgId: string): Promise<BackupDestinationSpec[]> {
    const destinations = await this.repository.destinations(orgId);
    return destinations.map((destination) => ({
      id: destination.id,
      name: destination.name,
      kind: destination.kind as 'sftp' | 's3',
      host: destination.host,
      port: destination.port,
      username: destination.username,
      path: destination.path,
      privateKey: destination.privateKeyEncrypted ? this.cipher.decrypt(destination.privateKeyEncrypted) : '',
      hostKey: destination.hostKey,
      endpoint: destination.endpoint,
      bucket: destination.bucket,
      accessKeyId: destination.accessKeyId,
      secretAccessKey: destination.secretAccessKeyEncrypted
        ? this.cipher.decrypt(destination.secretAccessKeyEncrypted)
        : '',
    }));
  }

  private build(
    subject: Subject,
    key: { recipient: string; lockedKey: string },
    policy: BackupPolicy | null,
    destinations: BackupDestinationSpec[],
  ): BackupJob {
    return {
      policyId: policy?.id ?? `manual-${subject.subject}`,
      serviceId: subject.subject,
      serviceName: subject.name,
      engine: (policy?.engine as BackupEngine | undefined) ?? subject.suggested.engine,
      port: policy?.port ?? subject.suggested.port,
      containerName: subject.containerName,
      schedule: policy?.every
        ? {
            every: policy.every as 'hourly' | 'daily' | 'weekly',
            hour: policy.hour,
            minute: policy.minute,
            weekday: policy.weekday,
          }
        : undefined,
      keep: policy
        ? { daily: policy.keepDaily, weekly: policy.keepWeekly, monthly: policy.keepMonthly }
        : DEFAULT_KEEP,
      // Restore tests on another server are reserved for later; until then they run where the data is.
      verify: policy?.verify ?? true,
      continuous: policy?.continuous ?? false,
      recipient: key.recipient,
      lockedKey: key.lockedKey,
      destinations: destinations.filter((destination) => policy?.destinationIds.includes(destination.id)),
    };
  }
}
