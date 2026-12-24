import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { SecretCipher } from '../../common/crypto/secret-cipher.service';
import { AgentRequests } from '../../agent-gateway/requests/agent-requests.service';
import { BackupConfigRepository } from '../repositories/backup-config.repository';
import { BackupPlanService } from './backup-plan.service';
import { BackupKeyUtil } from '../utils/backup-key.util';
import { SshKeyUtil } from '../utils/ssh-key.util';
import { BackupMapper } from '../mappers/backup.mapper';
import type { SaveDestinationDto, SavePolicyDto } from '../dto';
import { PANEL_SUBJECT, type BackupDestinationDto, type BackupKeyDto, type BackupPolicyDto } from '../interfaces';

const TEST_TIMEOUT_MS = 90_000;

/** The password, the places copies go, and the schedules. Every change is sent to the agents. */
@Injectable()
export class BackupSettingsService {
  constructor(
    private readonly repository: BackupConfigRepository,
    private readonly plan: BackupPlanService,
    private readonly requests: AgentRequests,
    private readonly cipher: SecretCipher,
  ) {}

  async key(orgId: string): Promise<BackupKeyDto> {
    const key = await this.repository.key(orgId);
    return { configured: Boolean(key), createdAt: key?.createdAt.toISOString() };
  }

  async setupKey(orgId: string, password: string): Promise<BackupKeyDto> {
    // Replacing the key would strand every existing backup behind a key nobody holds.
    if (await this.repository.key(orgId)) throw new ConflictException('A backup password is already set');
    await this.repository.createKey({ orgId, ...(await BackupKeyUtil.generate(password)) });
    await this.plan.pushAll(orgId);
    return this.key(orgId);
  }

  async changePassword(orgId: string, current: string, next: string): Promise<void> {
    const key = await this.repository.key(orgId);
    if (!key) throw new NotFoundException('No backup password is set');
    const identity = await BackupKeyUtil.unlock(key.lockedKey, current);
    await this.repository.updateKey(orgId, await BackupKeyUtil.lock(identity, next));
    await this.plan.pushAll(orgId);
  }

  async destinations(orgId: string): Promise<BackupDestinationDto[]> {
    return (await this.repository.destinations(orgId)).map(BackupMapper.destination);
  }

  async createDestination(orgId: string, dto: SaveDestinationDto): Promise<BackupDestinationDto> {
    const keys = dto.kind === 'sftp' ? SshKeyUtil.generate('berth-backups') : null;
    const destination = await this.repository.createDestination({
      orgId,
      name: dto.name.trim(),
      kind: dto.kind,
      host: dto.host ?? '',
      port: dto.port ?? 22,
      username: dto.username ?? '',
      path: dto.path ?? '',
      publicKey: keys?.publicKey ?? '',
      privateKeyEncrypted: keys ? this.cipher.encrypt(keys.privateKey) : '',
      endpoint: dto.endpoint?.trim() ?? '',
      bucket: dto.bucket?.trim() ?? '',
      accessKeyId: dto.accessKeyId ?? '',
      secretAccessKeyEncrypted: dto.secretAccessKey ? this.cipher.encrypt(dto.secretAccessKey) : '',
    });
    return BackupMapper.destination(destination);
  }

  async removeDestination(orgId: string, id: string): Promise<void> {
    if (!(await this.repository.deleteDestination(orgId, id))) throw new NotFoundException('Destination not found');
    await this.plan.pushAll(orgId);
  }

  /** Accepts the other server's identity the first time it is seen, and holds it to that after. */
  async testDestination(orgId: string, id: string): Promise<BackupDestinationDto> {
    const spec = (await this.plan.destinations(orgId)).find((destination) => destination.id === id);
    if (!spec) throw new NotFoundException('Destination not found');
    const server = (await this.repository.servers(orgId)).find((candidate) => !this.requests.unavailable(candidate.id));
    if (!server) throw new BadRequestException('No server is online with an agent that can test this');

    const result = (await this.requests.request(
      server.id,
      { kind: 'testDestination', destination: spec },
      TEST_TIMEOUT_MS,
    )) as { hostKey?: string; error?: string | null };
    const updated = await this.repository.updateDestination(id, {
      hostKey: result.hostKey ?? '',
      testedAt: new Date(),
      testError: result.error ?? null,
    });
    await this.plan.pushAll(orgId);
    return BackupMapper.destination(updated);
  }

  /** For when the other server was rebuilt and has a new identity. */
  async forgetHost(orgId: string, id: string): Promise<BackupDestinationDto> {
    if (!(await this.repository.destination(orgId, id))) throw new NotFoundException('Destination not found');
    const updated = await this.repository.updateDestination(id, { hostKey: '', testedAt: null, testError: null });
    await this.plan.pushAll(orgId);
    return BackupMapper.destination(updated);
  }

  async savePolicy(orgId: string, subjectId: string, dto: SavePolicyDto): Promise<BackupPolicyDto> {
    const subject = await this.plan.subject(orgId, subjectId);
    if ((dto.engine === 'panel') !== (subject.subject === PANEL_SUBJECT)) {
      throw new BadRequestException('That type does not fit this service');
    }
    if (dto.continuous && dto.engine !== 'postgres') {
      throw new BadRequestException('Continuous backup is available for Postgres');
    }
    if (!(await this.repository.key(orgId))) throw new BadRequestException('Set a backup password first');
    const known = new Set((await this.repository.destinations(orgId)).map((destination) => destination.id));
    if (dto.destinationIds.some((id) => !known.has(id))) throw new BadRequestException('Destination not found');

    const policy = await this.repository.savePolicy({
      ...dto,
      orgId,
      subject: subject.subject,
      serviceId: subject.subject === PANEL_SUBJECT ? null : subject.subject,
    });
    await this.plan.push(subject.serverId);
    return BackupMapper.policy(policy);
  }

  async removePolicy(orgId: string, subjectId: string): Promise<void> {
    const subject = await this.plan.subject(orgId, subjectId);
    await this.repository.deletePolicy(orgId, subject.subject);
    await this.plan.push(subject.serverId);
  }
}
