import { Deployment, Server, Service } from '@prisma/client';
import type { ServiceSource } from '@berth/protocol';
import type { ServiceDto } from '../interfaces';
import { ReplicaPolicyValidator } from '../validators/replica-policy.validator';

type ServiceWithServer = Service & {
  server: Pick<Server, 'name'>;
  environment?: { name: string } | null;
  configStack?: { path: string; mode: string } | null;
  deployments?: Pick<Deployment, 'status'>[];
};

export class ServiceMapper {
  static toDto(
    service: ServiceWithServer,
    usage: { cpuPct: number; memMb: number } = { cpuPct: 0, memMb: 0 },
  ): ServiceDto {
    return {
      id: service.id,
      name: service.name,
      kind: service.kind,
      state: service.state,
      activeDeployment: service.deployments?.[0]?.status,
      serverId: service.serverId,
      serverName: service.server.name,
      source: ServiceMapper.toSource(service),
      resources: {
        cpuCores: service.cpuCores,
        memoryMb: service.memoryMb,
        cpuShares: service.cpuShares ?? undefined,
      },
      diskGb: service.diskGb ?? undefined,
      volumePath: service.volumePath ?? undefined,
      replicas: service.replicas,
      replicaPolicy: ReplicaPolicyValidator.fromStored(service.replicaPolicy),
      deployStrategy: service.deployStrategy,
      stopGracePeriodSeconds: service.stopGracePeriodSeconds,
      autoRollback: service.autoRollback,
      autoDeploy: service.autoDeploy,
      watchPaths: service.watchPaths,
      diskLimited: service.volumeLimited,
      domain: service.domain ?? undefined,
      templateKind: service.templateKind ?? undefined,
      containerPort: service.containerPort ?? undefined,
      registryCredentialId: service.registryCredentialId ?? undefined,
      targetPlatform: service.targetPlatform ?? undefined,
      ...(service.volumeUsedMb !== null && service.volumeTotalMb !== null && service.volumeUsageAt
        ? { volumeUsage: { usedMb: service.volumeUsedMb, totalMb: service.volumeTotalMb, at: service.volumeUsageAt.toISOString() } }
        : {}),
      releaseCommand: service.releaseCommand ?? undefined,
      internalDomains: service.internalDomains,
      previewsEnabled: service.previewsEnabled,
      environmentId: service.environmentId ?? undefined,
      environmentName: service.environment?.name,
      alertsMuted: service.alertsMuted,
      previewOfId: service.previewOfId ?? undefined,
      prNumber: service.prNumber ?? undefined,
      config: service.configStackId && service.configStack
        ? {
            stackId: service.configStackId,
            path: service.configStack.path,
            mode: service.configStack.mode as 'single' | 'multi',
            key: service.configKey,
            overrides: service.configOverrides,
          }
        : undefined,
      usage,
      lastDeployedAt: service.lastDeployedAt?.toISOString(),
      lastSmartResourceAt: service.lastSmartResourceAt?.toISOString(),
      createdAt: service.createdAt.toISOString(),
    };
  }

  private static toSource(service: Service): ServiceSource {
    if (service.sourceKind === 'git') {
      return {
        kind: 'git',
        repo: service.repo ?? '',
        branch: service.branch ?? 'main',
        build: {
          builder: service.builder ?? 'auto',
          dockerfilePath: service.dockerfilePath ?? undefined,
          rootDirectory: service.rootDirectory ?? undefined,
          buildCommand: service.buildCommand ?? undefined,
          startCommand: service.startCommand ?? undefined,
        },
      };
    }
    return {
      kind: 'image',
      image: service.image ?? '',
      tag: service.tag ?? 'latest',
    };
  }
}
