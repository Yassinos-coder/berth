import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ConfigOverrides, type ConfigRemovals, type ServiceConfig } from '@berth/config';
import { ServiceRepository } from '../../services/repositories/service.repository';
import { DeployStrategyValidator } from '../../services/validators/deploy-strategy.validator';
import { ReplicaPolicyValidator } from '../../services/validators/replica-policy.validator';
import { SecretCipher } from '../../common/crypto/secret-cipher.service';
import { ConfigStackRepository, type ServiceWithConfigState } from '../repositories/config-stack.repository';
import { ServiceConfigMapper } from '../mappers/service-config.mapper';
import type { ConfigDomain, ConfigUpdateFields } from '../interfaces';

const NO_REMOVALS: ConfigRemovals = { envKeys: [], domains: [] };

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * Makes a service match a berth.json. Everything is validated before the
 * first write, so a rejected file leaves the service exactly as it was.
 */
@Injectable()
export class ConfigApplyService {
  constructor(
    private readonly configRepo: ConfigStackRepository,
    private readonly services: ServiceRepository,
    private readonly cipher: SecretCipher,
  ) {}

  async load(orgId: string, serviceId: string): Promise<ServiceWithConfigState> {
    const state = await this.configRepo.findService(orgId, serviceId);
    if (!state) throw new NotFoundException('Service not found');
    return state;
  }

  /** The service as it runs now, in berth.json terms. Secret values never leave. */
  actualOf(state: ServiceWithConfigState): ServiceConfig {
    return ServiceConfigMapper.toConfig(
      state,
      state.envVars.map((item) => ({
        key: item.key,
        value: item.isSecret ? '' : this.cipher.decrypt(item.value),
        isSecret: item.isSecret,
      })),
      state.proxyHosts,
    );
  }

  snapshotOf(state: ServiceWithConfigState): ServiceConfig | null {
    return (state.configSnapshot as ServiceConfig | null) ?? null;
  }

  /** Sets the service to `desired`, and removes what a newer file dropped. */
  async apply(orgId: string, serviceId: string, desired: ServiceConfig, removals: ConfigRemovals = NO_REMOVALS): Promise<void> {
    const state = await this.load(orgId, serviceId);

    const secretKeys = new Set(state.envVars.filter((item) => item.isSecret).map((item) => item.key));
    const missing = (desired.secrets ?? []).filter((key) => !secretKeys.has(key));
    if (missing.length > 0) {
      throw new BadRequestException(
        `${state.name}: berth.json needs ${missing.join(', ')}. Set ${missing.length === 1 ? 'it' : 'them'} as a secret under Variables.`,
      );
    }

    const update = this.changedColumns(ServiceConfigMapper.toUpdate(desired, state), state);
    this.assertStrategy(state, update);
    const { create: newHosts, remove: oldHosts } = await this.planDomains(state, desired, removals, update.containerPort);

    if (Object.keys(update).length > 0) {
      const result = await this.services.updateBuildConfig(orgId, serviceId, update);
      if (result.status === 'capacity') {
        throw new BadRequestException(`${state.name}: the CPU or memory limits exceed the server capacity`);
      }
      if (result.status === 'storage') {
        throw new BadRequestException(`${state.name}: not enough storage on the server for resources.diskGb`);
      }
      if (result.status === 'not-found') throw new NotFoundException('Service not found');
    }

    const current = new Map(state.envVars.map((item) => [item.key, item]));
    const envWrites = Object.entries(desired.env ?? {})
      .filter(([key, value]) => {
        const existing = current.get(key);
        return !existing || existing.isSecret || this.cipher.decrypt(existing.value) !== value;
      })
      .map(([key, value]) => ({ key, value }));
    await this.configRepo.upsertPlainEnv(serviceId, envWrites);
    await this.configRepo.deleteEnv(serviceId, removals.envKeys.filter((key) => current.has(key)));

    const port = update.containerPort ?? state.containerPort;
    if (newHosts.length > 0 && port) await this.configRepo.createProxyHosts(orgId, serviceId, port, newHosts);
    await this.configRepo.deleteProxyHosts(serviceId, oldHosts);
  }

  /**
   * Applies a newly read file: overridden settings keep their panel values,
   * everything else follows the file, and the file becomes the snapshot.
   */
  async applyFile(orgId: string, serviceId: string, file: ServiceConfig): Promise<void> {
    const state = await this.load(orgId, serviceId);
    const previous = this.snapshotOf(state);
    const overrides = state.configOverrides;
    const desired = ConfigOverrides.effective(file, this.actualOf(state), overrides);
    const removals = previous ? ConfigOverrides.removed(previous, file, overrides) : NO_REMOVALS;

    await this.apply(orgId, serviceId, desired, removals);
    await this.configRepo.setSnapshot(serviceId, file as Prisma.InputJsonValue);
    await this.recordOverrides(orgId, serviceId);
  }

  /**
   * Recomputes which file settings the service no longer matches. Called
   * after every panel edit, so an edit to a file-managed setting becomes an
   * override and an edit back to the file value stops being one.
   */
  async recordOverrides(orgId: string, serviceId: string): Promise<string[]> {
    const state = await this.load(orgId, serviceId);
    const snapshot = this.snapshotOf(state);
    if (!snapshot || !state.configStackId) return [];

    // The autoscaler moves the replica count on its own; that is not an edit.
    const autoscaled = DeployStrategyValidator.isAutoscaled(ReplicaPolicyValidator.fromStored(state.replicaPolicy));
    const overrides = ConfigOverrides.diff(snapshot, this.actualOf(state)).filter(
      (path) => !(autoscaled && path === 'deploy.replicas'),
    );
    await this.configRepo.setOverrides(serviceId, overrides);
    return overrides;
  }

  private changedColumns(update: ConfigUpdateFields, state: ServiceWithConfigState): ConfigUpdateFields {
    const row = state as unknown as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(update).filter(([column, value]) => !sameValue(row[column], value)),
    ) as ConfigUpdateFields;
  }

  private assertStrategy(state: ServiceWithConfigState, update: ConfigUpdateFields): void {
    const conflict = DeployStrategyValidator.conflict({
      strategy: update.deployStrategy ?? state.deployStrategy,
      replicas: update.replicas ?? state.replicas,
      autoscaled: DeployStrategyValidator.isAutoscaled(
        ReplicaPolicyValidator.fromStored(update.replicaPolicy ?? state.replicaPolicy),
      ),
    });
    if (conflict) throw new BadRequestException(`${state.name}: ${conflict}`);
  }

  private async planDomains(
    state: ServiceWithConfigState,
    desired: ServiceConfig,
    removals: ConfigRemovals,
    nextPort: number | undefined,
  ): Promise<{ create: ConfigDomain[]; remove: ConfigDomain[] }> {
    const key = (host: ConfigDomain) => `${host.domain}${host.path}`;
    const existing = new Set(state.proxyHosts.map(key));
    const wanted = (desired.networking?.domains ?? []).map((entry) => ServiceConfigMapper.parseDomain(entry));
    const create = wanted.filter((host) => !existing.has(key(host)));
    const remove = removals.domains
      .map((entry) => ServiceConfigMapper.parseDomain(entry))
      .filter((host) => existing.has(key(host)));

    if (create.length === 0) return { create, remove };
    if (!(nextPort ?? state.containerPort)) {
      throw new BadRequestException(`${state.name}: set networking.port so its domains know where to send traffic`);
    }
    for (const host of create) {
      if (await this.configRepo.isPanelDomain(host.domain)) {
        throw new BadRequestException(`${state.name}: ${host.domain} is the panel domain and cannot route to a service`);
      }
    }
    const taken = await this.configRepo.domainsTakenElsewhere(state.id, create);
    if (taken.length > 0) {
      throw new BadRequestException(
        `${state.name}: ${taken.map((host) => ServiceConfigMapper.formatDomain(host)).join(', ')} is already routed to another service`,
      );
    }
    return { create, remove };
  }
}
