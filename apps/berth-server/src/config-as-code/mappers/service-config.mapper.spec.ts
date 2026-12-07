import { describe, expect, it } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { ServiceConfigMapper } from './service-config.mapper';

function service(overrides: Record<string, unknown> = {}) {
  return {
    id: 'svc-1',
    name: 'api',
    sourceKind: 'git',
    image: null,
    tag: null,
    templateKind: null,
    builder: 'railpack',
    rootDirectory: 'apps/api',
    dockerfilePath: null,
    buildCommand: 'bun run build',
    startCommand: 'bun run start',
    targetPlatform: null,
    releaseCommand: null,
    command: [],
    replicas: 2,
    replicaPolicy: null,
    deployStrategy: 'rolling',
    stopGracePeriodSeconds: 10,
    autoRollback: true,
    cpuCores: 1,
    memoryMb: 1024,
    cpuShares: null,
    diskGb: null,
    containerPort: 3000,
    publicNetworking: false,
    volumeName: null,
    volumePath: null,
    previewsEnabled: false,
    alertsMuted: false,
    ...overrides,
  } as never;
}

describe('ServiceConfigMapper.toConfig', () => {
  it('describes a git service as the settings a berth.json would hold', () => {
    const config = ServiceConfigMapper.toConfig(
      service(),
      [
        { key: 'NODE_ENV', value: 'production', isSecret: false },
        { key: 'TOKEN', value: 'hidden', isSecret: true },
      ],
      [{ domain: 'api.example.com', path: '/' }, { domain: 'example.com', path: '/api' }],
    );

    expect(config.build).toEqual({ builder: 'railpack', rootDirectory: 'apps/api', buildCommand: 'bun run build' });
    expect(config.deploy).toMatchObject({ startCommand: 'bun run start', replicas: 2, strategy: 'rolling' });
    expect(config.networking).toEqual({ port: 3000, public: false, domains: ['api.example.com', 'example.com/api'] });
    expect(config.env).toEqual({ NODE_ENV: 'production' });
    expect(config.secrets).toEqual(['TOKEN']);
    expect(config).not.toHaveProperty('image');
  });

  it('describes an image service by its image reference and no build group', () => {
    const config = ServiceConfigMapper.toConfig(
      service({ sourceKind: 'image', image: 'redis', tag: '7', builder: null, rootDirectory: null, buildCommand: null, startCommand: null }),
      [],
      [],
    );
    expect(config.image).toBe('redis:7');
    expect(config.build).toBeUndefined();
    expect(config.deploy?.startCommand).toBeUndefined();
  });

  it('describes a template service by its template', () => {
    const config = ServiceConfigMapper.toConfig(
      service({ sourceKind: 'image', image: 'postgres', tag: '17', templateKind: 'postgres', volumePath: '/var/lib/postgresql/data' }),
      [],
      [],
    );
    expect(config.template).toBe('postgres');
    expect(config.image).toBeUndefined();
    expect(config.volume).toBeUndefined();
  });

  it('reports a stored autoscale policy', () => {
    const config = ServiceConfigMapper.toConfig(
      service({ replicaPolicy: { strategy: 'cpu', minReplicas: 1, maxReplicas: 4, targetCpuPct: 70, targetMemoryPct: 70, cooldownSeconds: 60 } }),
      [],
      [],
    );
    expect(config.deploy?.autoscale?.strategy).toBe('cpu');
  });
});

describe('ServiceConfigMapper.toUpdate', () => {
  it('maps each setting in the file to its column and nothing else', () => {
    const update = ServiceConfigMapper.toUpdate(
      { deploy: { releaseCommand: 'bunx prisma migrate deploy' }, resources: { memoryMb: 2048 }, networking: { port: 8080, public: true } },
      service(),
    );
    expect(update).toEqual({ releaseCommand: 'bunx prisma migrate deploy', memoryMb: 2048, containerPort: 8080, publicNetworking: true });
  });

  it('splits an image reference into image and tag', () => {
    const update = ServiceConfigMapper.toUpdate({ image: 'ghcr.io/acme/app:1.4' }, service({ sourceKind: 'image' }));
    expect(update).toEqual({ image: 'ghcr.io/acme/app', tag: '1.4' });
  });

  it('defaults a tagless image to latest and keeps a registry port', () => {
    const update = ServiceConfigMapper.toUpdate({ image: 'localhost:5000/app' }, service({ sourceKind: 'image' }));
    expect(update).toEqual({ image: 'localhost:5000/app', tag: 'latest' });
  });

  it('refuses build settings on an image service', () => {
    expect(() => ServiceConfigMapper.toUpdate({ build: { buildCommand: 'x' } }, service({ sourceKind: 'image' }))).toThrow(BadRequestException);
  });

  it('refuses an image on a git service', () => {
    expect(() => ServiceConfigMapper.toUpdate({ image: 'redis:7' }, service())).toThrow(BadRequestException);
  });

  it('names a new volume after the service and limits its disk', () => {
    const update = ServiceConfigMapper.toUpdate({ volume: { path: '/data/' }, resources: { diskGb: 5 } }, service());
    expect(update).toEqual({ volumePath: '/data', volumeName: 'api-data', diskGb: 5, volumeLimited: true });
  });

  it('refuses a disk size without a volume', () => {
    expect(() => ServiceConfigMapper.toUpdate({ resources: { diskGb: 5 } }, service())).toThrow(/volume/);
  });

  it('refuses a volume on a template service', () => {
    expect(() =>
      ServiceConfigMapper.toUpdate({ volume: { path: '/data' } }, service({ sourceKind: 'image', templateKind: 'postgres' })),
    ).toThrow(BadRequestException);
  });

  it('stores autoscaling as a normalized policy', () => {
    const update = ServiceConfigMapper.toUpdate({ deploy: { autoscale: { strategy: 'cpu', maxReplicas: 6 } } }, service());
    expect(update.replicaPolicy).toMatchObject({ strategy: 'cpu', maxReplicas: 6, minReplicas: 1 });
  });
});

describe('ServiceConfigMapper domains', () => {
  it('splits a domain entry into domain and path', () => {
    expect(ServiceConfigMapper.parseDomain('Example.com/api/')).toEqual({ domain: 'example.com', path: '/api' });
    expect(ServiceConfigMapper.parseDomain('app.example.com')).toEqual({ domain: 'app.example.com', path: '/' });
  });
});
