import { describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { ConfigSyncService } from './config-sync.service';

const actor = { id: 'github:dev', orgId: 'org-1', role: 'owner' } as never;

function stack(overrides: Record<string, unknown> = {}) {
  return {
    id: 'stack-1',
    orgId: 'org-1',
    serverId: 'srv-1',
    environmentId: null,
    repo: 'acme/app',
    branch: 'main',
    path: 'berth.json',
    mode: 'multi',
    services: [
      { id: 'svc-api', name: 'api', configKey: 'api', configOverrides: [] },
      { id: 'svc-db', name: 'db', configKey: 'db', configOverrides: [] },
    ],
    ...overrides,
  } as never;
}

const MULTI = JSON.stringify({
  services: {
    api: { resources: { memoryMb: 2048 }, env: { DB: '${{ db.DATABASE_URL }}' } },
    db: { template: 'postgres' },
  },
});

function build() {
  const configRepo = {
    findByRepoBranch: vi.fn().mockResolvedValue([stack()]),
    markFailed: vi.fn().mockResolvedValue(undefined),
    markSynced: vi.fn().mockResolvedValue(undefined),
    forgetSnapshot: vi.fn().mockResolvedValue(undefined),
  };
  const apply = { applyFile: vi.fn().mockResolvedValue(undefined) };
  const source = { read: vi.fn().mockResolvedValue(MULTI) };
  const creator = { create: vi.fn().mockResolvedValue('svc-new') };
  const service = new ConfigSyncService(configRepo as never, apply as never, source as never, creator as never);
  return { service, configRepo, apply, source, creator };
}

describe('ConfigSyncService.syncStack', () => {
  it('applies each service of the file to the service that follows it', async () => {
    const { service, apply, configRepo } = build();

    const result = await service.syncStack(stack(), { sha: 'abc1234', text: MULTI }, actor);

    expect(apply.applyFile).toHaveBeenCalledWith('org-1', 'svc-db', { template: 'postgres' });
    expect(apply.applyFile).toHaveBeenCalledWith('org-1', 'svc-api', expect.objectContaining({ resources: { memoryMb: 2048 } }));
    expect(result.applied.sort()).toEqual(['svc-api', 'svc-db']);
    expect(result.failed.size).toBe(0);
    expect(configRepo.markSynced).toHaveBeenCalledWith('stack-1', 'abc1234', null);
  });

  it('fails every service when the file is missing', async () => {
    const { service, apply, configRepo } = build();

    const result = await service.syncStack(stack(), { sha: 'abc1234', text: null }, actor);

    expect(apply.applyFile).not.toHaveBeenCalled();
    expect(result.failed.get('svc-api')).toMatch(/berth.json was not found/);
    expect(configRepo.markFailed).toHaveBeenCalled();
  });

  it('fails every service with the first errors when the file is invalid', async () => {
    const { service } = build();

    const result = await service.syncStack(stack(), { sha: 'abc1234', text: '{"services":{"api":{"resources":{"memoryMb":1}}}}' }, actor);

    expect(result.failed.get('svc-db')).toMatch(/services\.api\.resources\.memoryMb/);
  });

  it('keeps applying the other services when one is rejected', async () => {
    const { service, apply, configRepo } = build();
    apply.applyFile.mockImplementation(async (_org: string, id: string) => {
      if (id === 'svc-api') throw new BadRequestException('api: the CPU or memory limits exceed the server capacity');
    });

    const result = await service.syncStack(stack(), { sha: 'abc1234', text: MULTI }, actor);

    expect(result.failed.get('svc-api')).toMatch(/capacity/);
    expect(result.applied).toEqual(['svc-db']);
    expect(configRepo.markSynced).toHaveBeenCalledWith('stack-1', 'abc1234', expect.stringMatching(/capacity/));
  });

  it('creates services the file gained', async () => {
    const { service, creator } = build();
    const text = JSON.stringify({ services: { api: {}, db: { template: 'postgres' }, cache: { image: 'redis:7' } } });

    const result = await service.syncStack(stack(), { sha: 'abc1234', text }, actor);

    expect(creator.create).toHaveBeenCalledWith(actor, expect.anything(), expect.objectContaining({ key: 'cache' }), { secrets: [] });
    expect(result.created).toEqual(['svc-new']);
  });

  it('passes secret values given for a new service', async () => {
    const { service, creator } = build();
    const text = JSON.stringify({ services: { api: {}, db: { template: 'postgres' }, worker: { image: 'acme/worker:1', secrets: ['KEY'] } } });

    await service.syncStack(stack(), { sha: null, text }, actor, { worker: [{ key: 'KEY', value: 'v' }] });

    expect(creator.create).toHaveBeenCalledWith(actor, expect.anything(), expect.objectContaining({ key: 'worker' }), {
      secrets: [{ key: 'KEY', value: 'v' }],
    });
  });

  it('stops following a service the file no longer declares', async () => {
    const { service, configRepo, apply } = build();
    const text = JSON.stringify({ services: { api: {} } });

    await service.syncStack(stack(), { sha: 'abc1234', text }, actor);

    expect(apply.applyFile).toHaveBeenCalledTimes(1);
    expect(configRepo.forgetSnapshot).toHaveBeenCalledWith('svc-db');
  });

  it('matches the only service of a single-service file', async () => {
    const { service, apply } = build();
    const single = stack({ mode: 'single', services: [{ id: 'svc-api', name: 'api', configKey: null, configOverrides: [] }] });

    await service.syncStack(single, { sha: 'abc1234', text: '{"deploy":{"replicas":2}}' }, actor);

    expect(apply.applyFile).toHaveBeenCalledWith('org-1', 'svc-api', { deploy: { replicas: 2 } });
  });

  it('refuses a file that switched between single and multi service', async () => {
    const { service } = build();
    const result = await service.syncStack(stack(), { sha: 'abc1234', text: '{"deploy":{"replicas":2}}' }, actor);
    expect(result.failed.get('svc-api')).toMatch(/single/);
  });
});

describe('ConfigSyncService.syncForPush', () => {
  it('reads each stack file at the pushed commit', async () => {
    const { service, source } = build();

    const result = await service.syncForPush('org-1', 'acme/app', 'main', 'abc1234', actor);

    expect(source.read).toHaveBeenCalledWith('org-1', 'acme/app', 'abc1234', 'berth.json');
    expect(result.serverIds).toEqual(['srv-1']);
  });

  it('fails the stack services when GitHub cannot be read', async () => {
    const { service, source } = build();
    source.read.mockRejectedValue(new Error('GitHub API 502'));

    const result = await service.syncForPush('org-1', 'acme/app', 'main', 'abc1234', actor);

    expect(result.failed.get('svc-api')).toMatch(/could not be read/);
  });
});
