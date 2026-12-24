import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  ActivityKind,
  Builder,
  DeploymentStatus,
  DeploymentTrigger,
  ServiceKind,
  ServiceState,
  SourceKind,
} from '@prisma/client';
import { BACKUP_PROTOCOL_VERSION } from '@berth/protocol';
import { ServiceRepository } from '../repositories/service.repository';
import { ServiceMapper } from '../mappers/service.mapper';
import { ServiceSourceValidator } from '../validators/service-source.validator';
import { DatabaseConfigValidator } from '../validators/database-config.validator';
import { ServiceVolumeValidator } from '../validators/service-volume.validator';
import { DatabaseTemplateFactory } from '../templates/database-template.factory';
import { AppTemplateFactory } from '../templates/app-template.factory';
import { ServerRepository } from '../../servers/repositories/server.repository';
import { DeploymentRepository } from '../../deployments/repositories/deployment.repository';
import { ActivityService } from '../../activity/activity.service';
import { AgentRegistry } from '../../agent-gateway/registry/agent-registry.service';
import { TelemetryBuffer } from '../../agent-gateway/buffers/telemetry-buffer.service';
import { SecretCipher } from '../../common/crypto/secret-cipher.service';
import { RegistryCredentialRepository } from '../../registry-credentials/repositories/registry-credential.repository';
import { CreateServiceDto } from '../dto/create-service.dto';
import { UpdateServiceDto } from '../dto/update-service.dto';
import { ScaleServiceDto } from '../dto/scale-service.dto';
import { ReplicaPolicyValidator } from '../validators/replica-policy.validator';
import { DeployStrategyValidator } from '../validators/deploy-strategy.validator';
import { StorageBudgetValidator } from '../../common/validators/storage-budget.validator';
import { StorageQuotaService } from './storage-quota.service';
import { ReplicaEngineService } from './replica-engine.service';
import { GithubAppService } from '../../github-app/github-app.service';
import type { GithubCommitDto } from '../../github-app/interfaces';
import type { AuthenticatedUser } from '../../common/interfaces';
import { InternalDomainUtil } from '../../common/utils/internal-domain.util';
import { ConfigApplyService } from '../../config-as-code/services/config-apply.service';
import { ConfigSyncService } from '../../config-as-code/services/config-sync.service';
import { ConfigStackRepository } from '../../config-as-code/repositories/config-stack.repository';
import type { LogLine, MetricPeak, MetricPoint, ServiceDto } from '../interfaces';

function emptyToNull(value?: string): string | null | undefined {
  if (value === undefined) return undefined;
  return value.trim() === '' ? null : value;
}

export type ServiceAction = 'start' | 'stop' | 'restart' | 'redeploy';

type CreateInput = Parameters<ServiceRepository['create']>[0];

const ACTION_STATE: Record<Exclude<ServiceAction, 'redeploy'>, ServiceState> = {
  start: ServiceState.starting,
  stop: ServiceState.stopped,
  restart: ServiceState.starting,
};

// A redeploy builds beside the running container, so the container's state
// stays as it is; the deploy shows through its deployment row instead. Only a
// service with nothing running is marked as starting.
const IDLE_STATES: ServiceState[] = [ServiceState.stopped, ServiceState.crashed];

@Injectable()
export class ServicesService {
  constructor(
    private readonly repository: ServiceRepository,
    private readonly servers: ServerRepository,
    private readonly storageQuota: StorageQuotaService,
    private readonly deployments: DeploymentRepository,
    private readonly activityService: ActivityService,
    private readonly registry: AgentRegistry,
    private readonly telemetry: TelemetryBuffer,
    private readonly cipher: SecretCipher,
    private readonly registryCredentials: RegistryCredentialRepository,
    private readonly replicaEngine: ReplicaEngineService,
    private readonly github: GithubAppService,
    private readonly configApply?: ConfigApplyService,
    @Inject(forwardRef(() => ConfigSyncService))
    private readonly configSync?: ConfigSyncService,
    private readonly configStacks?: ConfigStackRepository,
  ) {}

  private readonly logger = new Logger(ServicesService.name);

  async list(orgId: string): Promise<ServiceDto[]> {
    const services = await this.repository.listByOrg(orgId);
    return services.map((service) =>
      ServiceMapper.toDto(service, this.usageFor(service.id)),
    );
  }

  async getById(orgId: string, id: string): Promise<ServiceDto> {
    const service = await this.repository.findById(orgId, id);
    if (!service) throw new NotFoundException('Service not found');
    return ServiceMapper.toDto(service, this.usageFor(id));
  }

  private usageFor(id: string): { cpuPct: number; memMb: number } {
    const latest = this.telemetry.getMetrics(id).at(-1);
    return latest ? { cpuPct: latest.cpuPct, memMb: latest.memMb } : { cpuPct: 0, memMb: 0 };
  }

  async logs(orgId: string, id: string): Promise<LogLine[]> {
    await this.getById(orgId, id);
    return this.telemetry.getLogs(id);
  }

  async metrics(orgId: string, id: string): Promise<MetricPoint[]> {
    await this.getById(orgId, id);
    return this.telemetry.getMetrics(id);
  }

  async metricsPeak(orgId: string, id: string): Promise<MetricPeak> {
    await this.getById(orgId, id);
    return this.telemetry.getDailyPeak(id);
  }

  /**
   * `deferReconcile` lets a caller create several services (a berth.json
   * stack) and reconcile once, after all of them and their references exist.
   */
  async create(
    user: AuthenticatedUser,
    dto: CreateServiceDto,
    options: { deferReconcile?: boolean } = {},
  ): Promise<ServiceDto> {
    const server = await this.servers.findById(user.orgId, dto.serverId);
    if (!server) throw new BadRequestException('Target server not found');

    if (
      dto.environmentId &&
      !(await this.repository.environmentExists(user.orgId, dto.environmentId))
    ) {
      throw new BadRequestException('Environment not found');
    }

    const input = dto.template
      ? this.buildFromTemplate(user, dto)
      : this.buildFromSource(user, dto);

    // An older agent would ignore them without a word, and they only run on the first start.
    if (dto.initScripts?.length && this.registry.protocolOf(dto.serverId) < BACKUP_PROTOCOL_VERSION) {
      throw new BadRequestException('Startup scripts need the server online with an up-to-date agent');
    }

    const strategyConflict = DeployStrategyValidator.conflict({
      strategy: dto.deployStrategy ?? 'rolling',
      replicas: dto.replicas ?? input.replicas ?? 1,
      autoscaled: DeployStrategyValidator.isAutoscaled(dto.replicaPolicy),
    });
    if (strategyConflict) throw new BadRequestException(strategyConflict);

    const creation = await this.repository.create({
      ...input,
      deployStrategy: dto.deployStrategy,
      stopGracePeriodSeconds: dto.stopGracePeriodSeconds,
      volumeLimited: Boolean((input.volumePath ?? dto.volumePath) && (input.diskGb ?? dto.diskGb)),
      replicas: dto.replicas ?? input.replicas ?? 1,
      replicaPolicy: dto.replicaPolicy
        ? ReplicaPolicyValidator.toJson(
            this.replicaEngine.normalizePolicy(dto.replicaPolicy),
          )
        : undefined,
      environmentId: dto.environmentId,
      internalDomains: [InternalDomainUtil.generate(dto.name)],
    });
    if (creation.status === 'capacity') {
      throw new BadRequestException(
        'Service CPU or memory limits exceed the target server capacity',
      );
    }
    if (creation.status === 'storage') {
      throw new BadRequestException(
        await this.storageQuota.explainShortfall(user.orgId, dto.serverId, dto.diskGb ?? 0),
      );
    }
    if (creation.status === 'not-found') {
      throw new BadRequestException('Target server not found');
    }
    const service = creation.value;

    if (service.sourceKind === SourceKind.git) {
      await this.deployments.create({
        orgId: user.orgId,
        serviceId: service.id,
        status: DeploymentStatus.queued,
        trigger: DeploymentTrigger.manual,
        author: user.id,
      });
    }

    await this.activityService.record(user.orgId, {
      kind: ActivityKind.deploy,
      title: `${service.name} created`,
      detail: `Reconciling on ${service.server.name}`,
      actor: user.id,
    });

    if (!options.deferReconcile) await this.registry.reconcileServer(dto.serverId);
    return ServiceMapper.toDto(service, this.usageFor(service.id));
  }

  async updateSettings(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateServiceDto,
  ): Promise<ServiceDto> {
    const service = await this.repository.findById(user.orgId, id);
    if (!service) throw new NotFoundException('Service not found');

    const volumeChange = this.resolveVolumeChange(service, dto.volumePath);

    const touchesBuild = [
      dto.rootDirectory,
      dto.buildCommand,
      dto.startCommand,
      dto.dockerfilePath,
      dto.builder,
    ].some((value) => value !== undefined);
    if (touchesBuild && service.sourceKind !== SourceKind.git) {
      throw new BadRequestException(
        'Build settings only apply to git-source services',
      );
    }
    const touchesImage = dto.image !== undefined || dto.tag !== undefined;
    if (touchesImage && service.sourceKind !== SourceKind.image) {
      throw new BadRequestException(
        'Image and tag only apply to image-source services',
      );
    }

    let registryCredentialId: string | null | undefined;
    if (dto.registryCredentialId !== undefined) {
      const trimmed = dto.registryCredentialId.trim();
      if (trimmed.length === 0) {
        registryCredentialId = null;
      } else {
        const credential = await this.registryCredentials.findById(
          user.orgId,
          trimmed,
        );
        if (!credential) {
          throw new BadRequestException('Registry credential not found');
        }
        registryCredentialId = trimmed;
      }
    }

    const name = dto.name?.trim();
    if (dto.replicas !== undefined && (dto.replicas < 1 || dto.replicas > 32)) {
      throw new BadRequestException('Replica count must be between 1 and 32');
    }
    const touchesResources = dto.resources !== undefined || dto.diskGb !== undefined;
    if (dto.enforceDiskLimit && dto.diskGb === undefined && !service.diskGb) {
      throw new BadRequestException('Choose a storage size to enforce.');
    }
    if (dto.diskGb !== undefined) {
      const sizeError = StorageBudgetValidator.sizeError(dto.diskGb);
      if (sizeError) throw new BadRequestException(sizeError);
      if (!volumeChange?.volumePath && !service.volumePath) {
        throw new BadRequestException(
          'Add a persistent volume path before choosing a storage size.',
        );
      }
    }
    const strategyConflict = DeployStrategyValidator.conflict({
      strategy: dto.deployStrategy ?? service.deployStrategy,
      replicas: dto.replicas ?? service.replicas,
      autoscaled: DeployStrategyValidator.isAutoscaled(
        dto.replicaPolicy ??
          ReplicaPolicyValidator.fromStored(service.replicaPolicy),
      ),
    });
    if (strategyConflict) throw new BadRequestException(strategyConflict);

    const update = await this.repository.updateBuildConfig(user.orgId, id, {
      name: name && name.length > 0 ? name : undefined,
      rootDirectory: emptyToNull(dto.rootDirectory),
      buildCommand: emptyToNull(dto.buildCommand),
      startCommand: emptyToNull(dto.startCommand),
      dockerfilePath: emptyToNull(dto.dockerfilePath),
      builder: dto.builder as Builder | undefined,
      registryCredentialId,
      targetPlatform: dto.targetPlatform,
      releaseCommand: emptyToNull(dto.releaseCommand),
      previewsEnabled: dto.previewsEnabled,
      alertsMuted: dto.alertsMuted,
      volumeLimited: dto.enforceDiskLimit === true ? true : undefined,
      diskGb: dto.diskGb,
      deployStrategy: dto.deployStrategy,
      stopGracePeriodSeconds: dto.stopGracePeriodSeconds,
      autoRollback: dto.autoRollback,
      autoDeploy: dto.autoDeploy,
      watchPaths: dto.watchPaths?.map((path) => path.trim()).filter(Boolean),
      replicas: dto.replicas,
      replicaPolicy: dto.replicaPolicy
        ? ReplicaPolicyValidator.toJson(
            this.replicaEngine.normalizePolicy(dto.replicaPolicy),
          )
        : undefined,
      cpuCores: dto.resources?.cpuCores,
      memoryMb: dto.resources?.memoryMb,
      cpuShares: dto.resources?.cpuShares,
      image: dto.image?.trim() || undefined,
      tag: dto.tag,
      ...volumeChange,
    });
    if (update.status === 'capacity') {
      throw new BadRequestException(
        'Replica CPU or memory limits exceed the target server capacity',
      );
    }
    if (update.status === 'storage') {
      throw new BadRequestException(
        await this.storageQuota.explainShortfall(
          user.orgId,
          service.serverId,
          dto.diskGb ?? service.diskGb ?? 0,
          id,
        ),
      );
    }
    if (update.status === 'not-found') {
      throw new NotFoundException('Service not found');
    }
    const updated = update.value;

    if (touchesResources) {
      await this.registry.reconcileServer(service.serverId, [id]);
    }
    await this.activityService.record(user.orgId, {
      kind: ActivityKind.deploy,
      title: `${updated.name} updated`,
      detail:
        touchesResources
          ? 'Resource limits updated and live reconciliation requested.'
          : touchesBuild || touchesImage || volumeChange
          ? 'Redeploy to apply the new configuration.'
          : 'Service settings updated.',
      actor: user.id,
    });
    return this.withConfigOverrides(updated);
  }

  async scale(
    user: AuthenticatedUser,
    id: string,
    dto: ScaleServiceDto,
  ): Promise<ServiceDto> {
    const service = await this.repository.findById(user.orgId, id);
    if (!service) throw new NotFoundException('Service not found');

    const nextReplicas = dto.replicas ?? service.replicas;
    if (nextReplicas < 1 || nextReplicas > 32) {
      throw new BadRequestException('Replica count must be between 1 and 32');
    }
    const strategyConflict = DeployStrategyValidator.conflict({
      strategy: service.deployStrategy,
      replicas: nextReplicas,
      autoscaled: DeployStrategyValidator.isAutoscaled(dto.replicaPolicy),
    });
    if (strategyConflict) throw new BadRequestException(strategyConflict);

    const update = await this.repository.updateReplicas(
      user.orgId,
      id,
      nextReplicas,
      dto.replicaPolicy
        ? ReplicaPolicyValidator.toJson(
            this.replicaEngine.normalizePolicy(dto.replicaPolicy),
          )
        : undefined,
    );
    if (update.status === 'capacity') {
      throw new BadRequestException(
        'Replica CPU or memory limits exceed the target server capacity',
      );
    }
    if (update.status === 'not-found' || update.status === 'storage') {
      throw new NotFoundException('Service not found');
    }
    const updated = update.value;

    await this.registry.reconcileServer(service.serverId, [id]);
    await this.activityService.record(user.orgId, {
      kind: ActivityKind.deploy,
      title: `${updated.name} scaled`,
      detail: `Replica count ${service.replicas} -> ${updated.replicas}.`,
      actor: user.id,
    });

    return this.withConfigOverrides(updated);
  }

  async getEnv(
    orgId: string,
    id: string,
  ): Promise<{ key: string; value: string; isSecret: boolean }[]> {
    await this.getById(orgId, id);
    const env = await this.repository.listEnv(id);
    return env.map((item) => ({
      key: item.key,
      value: this.cipher.decrypt(item.value),
      isSecret: item.isSecret,
    }));
  }

  async setEnv(
    user: AuthenticatedUser,
    id: string,
    env: { key: string; value: string; isSecret?: boolean }[],
  ): Promise<{ key: string; value: string; isSecret: boolean }[]> {
    const service = await this.repository.findById(user.orgId, id);
    if (!service) throw new NotFoundException('Service not found');

    const cleaned = env
      .map((item) => ({
        key: item.key.trim(),
        value: item.value,
        isSecret: Boolean(item.isSecret),
      }))
      .filter((item) => item.key.length > 0);

    await this.repository.replaceEnv(id, this.encryptEnv(cleaned));
    await this.activityService.record(user.orgId, {
      kind: ActivityKind.deploy,
      title: `${service.name} variables updated`,
      detail: `${cleaned.length} variable(s) — redeploy to apply.`,
      actor: user.id,
    });
    if (service.configStackId) await this.configApply?.recordOverrides(user.orgId, id);
    return this.getEnv(user.orgId, id);
  }

  async addInternalDomain(
    user: AuthenticatedUser,
    id: string,
    customDomain?: string,
  ): Promise<ServiceDto> {
    const service = await this.repository.findById(user.orgId, id);
    if (!service) throw new NotFoundException('Service not found');

    const domain = customDomain?.trim() || InternalDomainUtil.generate(service.name);
    if (customDomain) {
      const siblings = await this.repository.listByOrg(user.orgId);
      const taken = siblings.some(
        (other) =>
          other.id !== id &&
          other.serverId === service.serverId &&
          other.internalDomains.includes(domain),
      );
      if (taken) {
        throw new BadRequestException(
          `"${domain}" is already used by another service on this server`,
        );
      }
    }

    const updated = await this.repository.updateInternalDomains(user.orgId, id, [
      ...service.internalDomains,
      domain,
    ]);
    if (!updated) throw new NotFoundException('Service not found');
    await this.registry.reconcileServer(service.serverId);
    return ServiceMapper.toDto(updated, this.usageFor(updated.id));
  }

  async removeInternalDomain(
    user: AuthenticatedUser,
    id: string,
    domain: string,
  ): Promise<ServiceDto> {
    const service = await this.repository.findById(user.orgId, id);
    if (!service) throw new NotFoundException('Service not found');

    const next = service.internalDomains.filter((entry) => entry !== domain);
    const updated = await this.repository.updateInternalDomains(
      user.orgId,
      id,
      next,
    );
    if (!updated) throw new NotFoundException('Service not found');
    await this.registry.reconcileServer(service.serverId);
    return ServiceMapper.toDto(updated, this.usageFor(updated.id));
  }

  async runAction(
    user: AuthenticatedUser,
    id: string,
    action: ServiceAction,
  ): Promise<{ ok: boolean }> {
    const service = await this.repository.findById(user.orgId, id);
    if (!service) throw new NotFoundException('Service not found');

    // A redeploy checks berth.json first: a rejected file must leave the
    // service exactly as it was, state included.
    const head = action === 'redeploy' ? await this.redeployCommit(service) : null;
    if (action === 'redeploy') await this.applyConfigFile(user, service, head);

    const nextState =
      action !== 'redeploy'
        ? ACTION_STATE[action]
        : IDLE_STATES.includes(service.state)
          ? ServiceState.starting
          : service.state;
    const stateUpdate = await this.repository.updateStateWithCapacity(
      user.orgId,
      id,
      nextState,
    );
    if (stateUpdate.status === 'capacity') {
      throw new BadRequestException(
        'Service CPU or memory limits exceed the target server capacity',
      );
    }
    if (stateUpdate.status === 'not-found') {
      throw new NotFoundException('Service not found');
    }

    if (action === 'redeploy') {
      await this.deployments.clearServiceCommitPin(user.orgId, id);
      if (head) await this.repository.setSpecHash(user.orgId, id, head.sha);
      await this.deployments.create({
        orgId: user.orgId,
        serviceId: id,
        status: DeploymentStatus.queued,
        trigger: DeploymentTrigger.redeploy,
        branch: service.sourceKind === SourceKind.git ? (service.branch ?? undefined) : undefined,
        commitSha: head?.sha,
        commitMessage: head?.message,
        author: user.id,
      });
    }

    if (action === 'stop') {
      this.registry.removeService(service.serverId, id);
    } else if (action === 'redeploy') {
      await this.registry.reconcileServer(service.serverId, [id]);
    } else {
      await this.registry.reconcileServer(service.serverId);
    }

    await this.activityService.record(user.orgId, {
      kind: ActivityKind.deploy,
      title: `Service ${action} requested`,
      actor: user.id,
    });
    return { ok: true };
  }

  /**
   * The branch head a git redeploy should build. Without it the agent rebuilds
   * the last commit the service saw, which is stale whenever a push webhook was
   * missed. A GitHub outage must not block a redeploy, so a failed lookup falls
   * back to that last commit.
   */
  private async redeployCommit(service: {
    id: string;
    orgId: string;
    sourceKind: SourceKind;
    repo: string | null;
    branch: string | null;
  }): Promise<GithubCommitDto | null> {
    if (service.sourceKind !== SourceKind.git || !service.repo) return null;
    try {
      return await this.github.branchHead(service.orgId, service.repo, service.branch ?? 'main');
    } catch (error) {
      this.logger.warn(`redeploy of ${service.id} could not read the branch head: ${String(error)}`);
      return null;
    }
  }

  /**
   * A redeploy of a service a berth.json manages re-reads the file at the
   * commit it builds. A rejected file fails the deploy with the reason
   * instead of quietly building with stale settings.
   */
  private async applyConfigFile(
    user: AuthenticatedUser,
    service: { id: string; orgId: string; configStackId: string | null; branch: string | null },
    head: GithubCommitDto | null,
  ): Promise<void> {
    if (!service.configStackId || !this.configSync || !this.configStacks) return;
    const stack = await this.configStacks.findById(user.orgId, service.configStackId);
    if (!stack?.repo || !head) return;

    let text: string | null;
    try {
      text = await this.github.readFile(user.orgId, stack.repo, head.sha, stack.path);
    } catch (error) {
      // Same rule as the branch head: GitHub being down must not block a redeploy.
      this.logger.warn(`redeploy of ${service.id} could not read ${stack.path}: ${String(error)}`);
      return;
    }
    const result = await this.configSync.syncStack(stack, { sha: head.sha, text }, user);
    const failure = result.failed.get(service.id);
    if (!failure) return;

    await this.configStacks.recordFailedDeployment({
      orgId: user.orgId,
      serviceId: service.id,
      trigger: 'redeploy',
      branch: service.branch ?? undefined,
      commitSha: head.sha,
      commitMessage: head.message,
      author: user.id,
      configPath: stack.path,
      configError: failure,
    });
    throw new BadRequestException(failure);
  }

  /** Panel edits to settings a berth.json manages become overrides. */
  private async withConfigOverrides(
    service: Parameters<typeof ServiceMapper.toDto>[0] & { orgId: string },
  ): Promise<ServiceDto> {
    if (!service.configStackId || !this.configApply) {
      return ServiceMapper.toDto(service, this.usageFor(service.id));
    }
    const overrides = await this.configApply.recordOverrides(service.orgId, service.id);
    return ServiceMapper.toDto({ ...service, configOverrides: overrides }, this.usageFor(service.id));
  }

  async remove(orgId: string, id: string): Promise<void> {
    const service = await this.repository.findById(orgId, id);
    if (!service) throw new NotFoundException('Service not found');

    const { serverId } = service;
    await this.repository.delete(orgId, id);
    this.telemetry.clear(id);
    this.registry.removeService(serverId, id);
    await this.registry.reconcileServer(serverId);
  }

  private buildFromTemplate(
    user: AuthenticatedUser,
    dto: CreateServiceDto,
  ): CreateInput {
    if (AppTemplateFactory.isApp(dto.template!)) {
      return this.buildFromAppTemplate(user, dto);
    }
    const generated = DatabaseTemplateFactory.build(dto.template!, dto.name, {
      username: dto.username,
      password: dto.password,
      tag: dto.templateTag,
    });
    return {
      orgId: user.orgId,
      serverId: dto.serverId,
      name: dto.name,
      kind:
        generated.targetKind === 'bucket'
          ? ServiceKind.bucket
          : ServiceKind.database,
      sourceKind: SourceKind.image,
      image: generated.image,
      tag: generated.tag,
      cpuCores: dto.resources.cpuCores,
      memoryMb: dto.resources.memoryMb,
      cpuShares: dto.resources.cpuShares,
      diskGb: dto.diskGb,
      replicas: dto.replicas ?? 1,
      templateKind: generated.templateKind,
      containerPort: generated.containerPort,
      publicNetworking: dto.publicNetworking ?? false,
      volumeName: generated.volumeName,
      volumePath: generated.volumePath,
      command: generated.command,
      env: this.encryptEnv(generated.env),
      ...this.databaseConfig(generated.templateKind, dto),
    };
  }

  private databaseConfig(kind: string, dto: CreateServiceDto) {
    const scripts = DatabaseConfigValidator.scripts(kind, dto.initScripts ?? []);
    return {
      serverSettings: DatabaseConfigValidator.settings(kind, dto.serverSettings ?? []),
      initScriptsEncrypted: scripts.length > 0 ? this.cipher.encrypt(JSON.stringify(scripts)) : undefined,
    };
  }

  private buildFromAppTemplate(
    user: AuthenticatedUser,
    dto: CreateServiceDto,
  ): CreateInput {
    const generated = AppTemplateFactory.build(dto.template!, dto.name);
    return {
      orgId: user.orgId,
      serverId: dto.serverId,
      name: dto.name,
      kind: ServiceKind.image,
      domain: dto.domain,
      sourceKind: SourceKind.image,
      image: generated.image,
      tag: generated.tag,
      cpuCores: dto.resources.cpuCores,
      memoryMb: dto.resources.memoryMb,
      cpuShares: dto.resources.cpuShares,
      diskGb: dto.diskGb,
      replicas: dto.replicas ?? 1,
      templateKind: generated.templateKind,
      containerPort: generated.containerPort,
      publicNetworking: dto.publicNetworking ?? false,
      volumeName: generated.volumeName,
      volumePath: generated.volumePath,
      command: generated.command,
      env: this.encryptEnv(generated.env),
    };
  }

  private buildFromSource(
    user: AuthenticatedUser,
    dto: CreateServiceDto,
  ): CreateInput {
    if (!dto.source) {
      throw new BadRequestException('A source or template is required');
    }
    const source = ServiceSourceValidator.normalize(dto);
    const volumePath = dto.volumePath
      ? ServiceVolumeValidator.normalize(dto.volumePath)
      : null;
    return {
      ...(volumePath
        ? {
            volumeName: ServiceVolumeValidator.volumeNameFor(dto.name),
            volumePath,
          }
        : {}),
      orgId: user.orgId,
      serverId: dto.serverId,
      name: dto.name,
      kind: dto.kind,
      domain: dto.domain,
      cpuCores: dto.resources.cpuCores,
      memoryMb: dto.resources.memoryMb,
      cpuShares: dto.resources.cpuShares,
      diskGb: dto.diskGb,
      publicNetworking: dto.publicNetworking ?? false,
      containerPort: dto.containerPort,
      command: dto.command,
      env: this.encryptEnv(
        (dto.env ?? []).map((item) => ({
          key: item.key,
          value: item.value,
          isSecret: Boolean(item.isSecret),
        })),
      ),
      ...source,
    };
  }

  private resolveVolumeChange(
    service: { templateKind: string | null; volumeName: string | null; name: string },
    rawPath: string | undefined,
  ): { volumeName?: string; volumePath: string | null } | undefined {
    if (rawPath === undefined) return undefined;
    if (service.templateKind) {
      throw new BadRequestException(
        'The volume of a template service is managed by the template',
      );
    }
    const volumePath = ServiceVolumeValidator.normalize(rawPath);
    if (!volumePath) return { volumePath: null };
    return {
      volumeName:
        service.volumeName ?? ServiceVolumeValidator.volumeNameFor(service.name),
      volumePath,
    };
  }

  private encryptEnv(
    env: { key: string; value: string; isSecret: boolean }[],
  ): { key: string; value: string; isSecret: boolean }[] {
    return env.map((item) => ({
      key: item.key,
      value: item.isSecret ? this.cipher.encrypt(item.value) : item.value,
      isSecret: item.isSecret,
    }));
  }
}
