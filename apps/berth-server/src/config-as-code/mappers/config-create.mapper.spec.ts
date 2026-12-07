import { describe, expect, it } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { ConfigCreateMapper } from './config-create.mapper';

const base = { serverId: 'srv-1', environmentId: 'env-1', repo: 'acme/app', branch: 'main' };

describe('ConfigCreateMapper.toCreateDto', () => {
  it('builds a git service from the repository with the file build settings', () => {
    const dto = ConfigCreateMapper.toCreateDto(
      {
        build: { builder: 'dockerfile', rootDirectory: 'apps/api', dockerfilePath: 'Dockerfile', buildCommand: 'make' },
        deploy: { startCommand: 'node dist/main.js', replicas: 2, strategy: 'rolling', stopGracePeriodSeconds: 15 },
        resources: { cpuCores: 2, memoryMb: 2048 },
        networking: { port: 3000, public: true },
        volume: { path: '/data' },
        env: { NODE_ENV: 'production' },
        secrets: ['TOKEN'],
      },
      { ...base, name: 'api', secrets: [{ key: 'TOKEN', value: 's3cret' }, { key: 'UNLISTED', value: 'x' }] },
    );

    expect(dto).toMatchObject({
      name: 'api',
      kind: 'git',
      serverId: 'srv-1',
      environmentId: 'env-1',
      source: {
        kind: 'git',
        repo: 'acme/app',
        branch: 'main',
        build: { builder: 'dockerfile', rootDirectory: 'apps/api', dockerfilePath: 'Dockerfile', buildCommand: 'make', startCommand: 'node dist/main.js' },
      },
      resources: { cpuCores: 2, memoryMb: 2048 },
      replicas: 2,
      deployStrategy: 'rolling',
      stopGracePeriodSeconds: 15,
      containerPort: 3000,
      publicNetworking: true,
      volumePath: '/data',
    });
    expect(dto.env).toEqual([
      { key: 'NODE_ENV', value: 'production', isSecret: false },
      { key: 'TOKEN', value: 's3cret', isSecret: true },
    ]);
  });

  it('builds an image service and splits its tag', () => {
    const dto = ConfigCreateMapper.toCreateDto({ image: 'redis:7' }, { ...base, name: 'cache', secrets: [] });
    expect(dto).toMatchObject({ kind: 'image', source: { kind: 'image', image: 'redis', tag: '7' }, resources: { cpuCores: 1, memoryMb: 512 } });
  });

  it('builds a database template service', () => {
    const dto = ConfigCreateMapper.toCreateDto({ template: 'postgres', resources: { diskGb: 10 } }, { ...base, name: 'db', secrets: [] });
    expect(dto).toMatchObject({ kind: 'database', template: 'postgres', diskGb: 10 });
    expect(dto.source).toBeUndefined();
  });

  it('builds an app template service', () => {
    const dto = ConfigCreateMapper.toCreateDto({ template: 'n8n' }, { ...base, name: 'flows', secrets: [] });
    expect(dto).toMatchObject({ kind: 'image', template: 'n8n' });
  });

  it('refuses an unknown template', () => {
    expect(() => ConfigCreateMapper.toCreateDto({ template: 'oracle' }, { ...base, name: 'db', secrets: [] })).toThrow(BadRequestException);
  });

  it('refuses a repository service when the file did not come from a repository', () => {
    expect(() => ConfigCreateMapper.toCreateDto({}, { ...base, repo: null, branch: null, name: 'api', secrets: [] })).toThrow(/repository/);
  });

  it('lists secrets the file needs that were not given a value', () => {
    expect(ConfigCreateMapper.missingSecrets({ secrets: ['A', 'B'] }, [{ key: 'A', value: '1' }, { key: 'B', value: '' }])).toEqual(['B']);
  });
});

describe('ConfigCreateMapper.order', () => {
  it('creates templates and images before the services that reference them', () => {
    const order = ConfigCreateMapper.order([
      { key: 'api', config: { env: { URL: '${{ worker.HOST }}' } } },
      { key: 'worker', config: { env: { DB: '${{ db.DATABASE_URL }}' } } },
      { key: 'db', config: { template: 'postgres' } },
      { key: 'cache', config: { image: 'redis:7' } },
    ]);
    expect(order.map((entry) => entry.key)).toEqual(['db', 'cache', 'worker', 'api']);
  });

  it('keeps file order when references form a cycle', () => {
    const order = ConfigCreateMapper.order([
      { key: 'a', config: { env: { X: '${{ b.HOST }}' } } },
      { key: 'b', config: { env: { X: '${{ a.HOST }}' } } },
    ]);
    expect(order.map((entry) => entry.key)).toEqual(['a', 'b']);
  });
});
