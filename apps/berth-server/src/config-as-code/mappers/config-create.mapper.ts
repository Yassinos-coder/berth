import { BadRequestException } from '@nestjs/common';
import { ServiceKind } from '@prisma/client';
import { ConfigReferences, type ConfigServiceEntry, type ServiceConfig } from '@berth/config';
import type { CreateServiceDto } from '../../services/dto/create-service.dto';
import { DatabaseTemplateFactory } from '../../services/templates/database-template.factory';
import { AppTemplateFactory } from '../../services/templates/app-template.factory';
import { ImageReferenceUtil } from '../utils/image-reference.util';
import type { ConfigCreateContext, ConfigSecretValue } from '../interfaces';

const GIT_DEFAULT_RESOURCES = { cpuCores: 1, memoryMb: 1024 };
const IMAGE_DEFAULT_RESOURCES = { cpuCores: 1, memoryMb: 512 };

function sourceRank(config: ServiceConfig): number {
  if (config.template) return 0;
  if (config.image) return 1;
  return 2;
}

/** Turns one file entry into the request that creates its service. */
export class ConfigCreateMapper {
  /**
   * The create request for a new service. Settings the create request cannot
   * carry (release command, autoscaling, domains...) are applied right after.
   */
  static toCreateDto(config: ServiceConfig, context: ConfigCreateContext): CreateServiceDto {
    const env = [
      ...Object.entries(config.env ?? {}).map(([key, value]) => ({ key, value, isSecret: false })),
      ...context.secrets
        .filter((secret) => (config.secrets ?? []).includes(secret.key))
        .map((secret) => ({ key: secret.key, value: secret.value, isSecret: true })),
    ];
    const common = {
      name: context.name,
      serverId: context.serverId,
      environmentId: context.environmentId ?? undefined,
      resources: {
        cpuCores: config.resources?.cpuCores ?? (config.template || config.image ? IMAGE_DEFAULT_RESOURCES : GIT_DEFAULT_RESOURCES).cpuCores,
        memoryMb: config.resources?.memoryMb ?? (config.template || config.image ? IMAGE_DEFAULT_RESOURCES : GIT_DEFAULT_RESOURCES).memoryMb,
        cpuShares: config.resources?.cpuShares,
      },
      diskGb: config.resources?.diskGb,
      replicas: config.deploy?.replicas,
      deployStrategy: config.deploy?.strategy,
      stopGracePeriodSeconds: config.deploy?.stopGracePeriodSeconds,
      publicNetworking: config.networking?.public,
    };

    if (config.template) {
      const isDatabase = DatabaseTemplateFactory.isDatabase(config.template);
      if (!isDatabase && !AppTemplateFactory.isApp(config.template)) {
        throw new BadRequestException(`${context.name}: unknown template "${config.template}"`);
      }
      return { ...common, kind: isDatabase ? ServiceKind.database : ServiceKind.image, template: config.template } as CreateServiceDto;
    }

    const shared = {
      ...common,
      containerPort: config.networking?.port,
      command: config.deploy?.command,
      volumePath: config.volume?.path,
      env,
    };

    if (config.image) {
      const { image, tag } = ImageReferenceUtil.split(config.image);
      return { ...shared, kind: ServiceKind.image, source: { kind: 'image', image, tag } } as CreateServiceDto;
    }

    if (!context.repo) {
      throw new BadRequestException(
        `${context.name}: a service built from a repository needs a berth.json read from GitHub; give it an image or template instead`,
      );
    }
    return {
      ...shared,
      kind: ServiceKind.git,
      source: {
        kind: 'git',
        repo: context.repo,
        branch: context.branch ?? 'main',
        build: {
          builder: config.build?.builder ?? 'auto',
          rootDirectory: config.build?.rootDirectory,
          dockerfilePath: config.build?.dockerfilePath,
          buildCommand: config.build?.buildCommand,
          startCommand: config.deploy?.startCommand,
        },
      },
    } as CreateServiceDto;
  }

  /** Secrets the file lists that still have no value. */
  static missingSecrets(config: ServiceConfig, provided: ConfigSecretValue[]): string[] {
    const given = new Set(provided.filter((secret) => secret.value.length > 0).map((secret) => secret.key));
    return (config.secrets ?? []).filter((key) => !given.has(key));
  }

  /**
   * Creation order: templates, then images, then repository builds, and a
   * service only after the services it references. A reference cycle falls
   * back to file order, since references resolve at reconcile time anyway.
   */
  static order(entries: ConfigServiceEntry[]): ConfigServiceEntry[] {
    const keys = new Set(entries.map((entry) => entry.key));
    const remaining = entries
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) => sourceRank(a.entry.config) - sourceRank(b.entry.config) || a.index - b.index)
      .map(({ entry }) => entry);
    const placed = new Set<string | null>();
    const ordered: ConfigServiceEntry[] = [];

    while (remaining.length > 0) {
      const readyIndex = remaining.findIndex((entry) =>
        ConfigReferences.dependencies(entry.config)
          .filter((name) => keys.has(name) && name !== entry.key)
          .every((name) => placed.has(name)),
      );
      const [next] = remaining.splice(readyIndex === -1 ? 0 : readyIndex, 1);
      placed.add(next.key);
      ordered.push(next);
    }
    return ordered;
  }
}
