import { BadRequestException } from '@nestjs/common';
import type { Builder, DeployStrategy, Service } from '@prisma/client';
import type { AutoscaleConfig, ServiceConfig } from '@berth/config';
import { ReplicaPolicyValidator } from '../../services/validators/replica-policy.validator';
import { ServiceVolumeValidator } from '../../services/validators/service-volume.validator';
import { StorageBudgetValidator } from '../../common/validators/storage-budget.validator';
import { ImageReferenceUtil } from '../utils/image-reference.util';
import type { ConfigDomain, ConfigEnvVar, ConfigUpdateFields } from '../interfaces';

type ConfigurableService = Pick<
  Service,
  | 'name'
  | 'sourceKind'
  | 'image'
  | 'tag'
  | 'templateKind'
  | 'builder'
  | 'rootDirectory'
  | 'dockerfilePath'
  | 'buildCommand'
  | 'startCommand'
  | 'targetPlatform'
  | 'releaseCommand'
  | 'command'
  | 'replicas'
  | 'replicaPolicy'
  | 'deployStrategy'
  | 'stopGracePeriodSeconds'
  | 'autoRollback'
  | 'cpuCores'
  | 'memoryMb'
  | 'cpuShares'
  | 'diskGb'
  | 'containerPort'
  | 'publicNetworking'
  | 'volumeName'
  | 'volumePath'
  | 'previewsEnabled'
  | 'alertsMuted'
>;

function compact<T extends Record<string, unknown>>(value: T): T | undefined {
  const entries = Object.entries(value).filter(([, item]) => item !== undefined && item !== null);
  return entries.length > 0 ? (Object.fromEntries(entries) as T) : undefined;
}

/** Converts between a service row and the berth.json settings that describe it. */
export class ServiceConfigMapper {
  /** The service as it runs now, written the way a berth.json would write it. */
  static toConfig(service: ConfigurableService, env: ConfigEnvVar[], hosts: ConfigDomain[]): ServiceConfig {
    const isGit = service.sourceKind === 'git';
    const policy = ReplicaPolicyValidator.fromStored(service.replicaPolicy);
    const plain = env.filter((item) => !item.isSecret);
    const secrets = env.filter((item) => item.isSecret).map((item) => item.key).sort();
    const domains = hosts.map((host) => ServiceConfigMapper.formatDomain(host));

    const config: ServiceConfig = {
      image: !isGit && !service.templateKind && service.image ? ImageReferenceUtil.join(service.image, service.tag) : undefined,
      template: service.templateKind ?? undefined,
      build: isGit
        ? compact({
            builder: service.builder ?? undefined,
            rootDirectory: service.rootDirectory ?? undefined,
            dockerfilePath: service.dockerfilePath ?? undefined,
            buildCommand: service.buildCommand ?? undefined,
            targetPlatform: (service.targetPlatform as 'linux/amd64' | 'linux/arm64' | null) ?? undefined,
          })
        : undefined,
      deploy: compact({
        startCommand: isGit ? (service.startCommand ?? undefined) : undefined,
        releaseCommand: service.releaseCommand ?? undefined,
        command: service.command.length > 0 ? service.command : undefined,
        replicas: service.replicas,
        autoscale: policy ? (policy as AutoscaleConfig) : undefined,
        strategy: service.deployStrategy,
        stopGracePeriodSeconds: service.stopGracePeriodSeconds,
        autoRollback: service.autoRollback,
      }),
      resources: compact({
        cpuCores: service.cpuCores,
        memoryMb: service.memoryMb,
        cpuShares: service.cpuShares ?? undefined,
        diskGb: service.volumePath ? (service.diskGb ?? undefined) : undefined,
      }),
      networking: compact({
        port: service.containerPort ?? undefined,
        public: service.publicNetworking,
        domains: domains.length > 0 ? domains : undefined,
      }),
      volume: !service.templateKind && service.volumePath ? { path: service.volumePath } : undefined,
      env: plain.length > 0 ? Object.fromEntries(plain.map((item) => [item.key, item.value])) : undefined,
      secrets: secrets.length > 0 ? secrets : undefined,
      previews: { enabled: service.previewsEnabled },
      alerts: { muted: service.alertsMuted },
    };
    return compact(config as Record<string, unknown>) as ServiceConfig;
  }

  /**
   * The columns to write so the service matches `config`. Only settings the
   * config holds are written; everything else is left as it is.
   */
  static toUpdate(config: ServiceConfig, service: ConfigurableService): ConfigUpdateFields {
    const isGit = service.sourceKind === 'git';
    const update: ConfigUpdateFields = {};

    if (config.image !== undefined) {
      if (isGit || service.templateKind) {
        throw new BadRequestException(`${service.name}: image only applies to image services`);
      }
      Object.assign(update, ImageReferenceUtil.split(config.image));
    }

    if (config.build) {
      if (!isGit) throw new BadRequestException(`${service.name}: build only applies to services built from a repository`);
      Object.assign(update, compact({
        builder: config.build.builder as Builder | undefined,
        rootDirectory: config.build.rootDirectory,
        dockerfilePath: config.build.dockerfilePath,
        buildCommand: config.build.buildCommand,
        targetPlatform: config.build.targetPlatform,
      }));
    }

    const deploy = config.deploy;
    if (deploy) {
      if (deploy.startCommand !== undefined && !isGit) {
        throw new BadRequestException(`${service.name}: startCommand only applies to services built from a repository`);
      }
      Object.assign(update, compact({
        startCommand: deploy.startCommand,
        releaseCommand: deploy.releaseCommand,
        command: deploy.command,
        replicas: deploy.replicas,
        replicaPolicy: deploy.autoscale
          ? ReplicaPolicyValidator.toJson(ReplicaPolicyValidator.normalize(deploy.autoscale))
          : undefined,
        deployStrategy: deploy.strategy as DeployStrategy | undefined,
        stopGracePeriodSeconds: deploy.stopGracePeriodSeconds,
        autoRollback: deploy.autoRollback,
      }));
    }

    if (config.volume) {
      if (service.templateKind) {
        throw new BadRequestException(`${service.name}: the volume of a template service is managed by the template`);
      }
      const volumePath = ServiceVolumeValidator.normalize(config.volume.path);
      if (volumePath) {
        update.volumePath = volumePath;
        update.volumeName = service.volumeName ?? ServiceVolumeValidator.volumeNameFor(service.name);
      }
    }

    const resources = config.resources;
    if (resources) {
      Object.assign(update, compact({ cpuCores: resources.cpuCores, memoryMb: resources.memoryMb, cpuShares: resources.cpuShares }));
      if (resources.diskGb !== undefined) {
        if (!update.volumePath && !service.volumePath) {
          throw new BadRequestException(`${service.name}: set volume.path before resources.diskGb`);
        }
        const sizeError = StorageBudgetValidator.sizeError(resources.diskGb);
        if (sizeError) throw new BadRequestException(`${service.name}: ${sizeError}`);
        update.diskGb = resources.diskGb;
        update.volumeLimited = true;
      }
    }

    if (config.networking) {
      Object.assign(update, compact({ containerPort: config.networking.port, publicNetworking: config.networking.public }));
    }
    if (config.previews?.enabled !== undefined) update.previewsEnabled = config.previews.enabled;
    if (config.alerts?.muted !== undefined) update.alertsMuted = config.alerts.muted;
    return update;
  }

  /** `example.com/api` → domain + path, the shape a proxy host stores. */
  static parseDomain(entry: string): ConfigDomain {
    const slash = entry.indexOf('/');
    const domain = (slash === -1 ? entry : entry.slice(0, slash)).toLowerCase();
    const rawPath = slash === -1 ? '/' : entry.slice(slash);
    const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') || '/' : '/';
    return { domain, path };
  }

  static formatDomain(host: ConfigDomain): string {
    return host.path === '/' ? host.domain : `${host.domain}${host.path}`;
  }
}
