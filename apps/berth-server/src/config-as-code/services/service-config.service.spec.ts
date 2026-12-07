import { describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { BerthConfigParser } from '@berth/config';
import { ServiceConfigService } from './service-config.service';

const user = { id: 'user-1', orgId: 'org-1', role: 'owner' } as never;
const stackRow = { id: 'stack-1', orgId: 'org-1', serverId: 'srv-1', repo: 'acme/app', branch: 'main', path: 'berth.json', mode: 'single', lastSha: 'abc', lastError: null, lastAppliedAt: null, services: [] };

function state(overrides: Record<string, unknown> = {}) {
  return {
    id: 'svc-1',
    orgId: 'org-1',
    serverId: 'srv-1',
    name: 'api',
    sourceKind: 'git',
    repo: 'acme/app',
    branch: 'main',
    rootDirectory: null,
    replicaPolicy: null,
    configStackId: 'stack-1',
    configKey: null,
    configStack: stackRow,
    configSnapshot: { resources: { memoryMb: 1024 }, secrets: ['TOKEN'] },
    configOverrides: ['resources.memoryMb'],
    envVars: [],
    ...overrides,
  };
}

function build(current: Record<string, unknown> = state(), actual: Record<string, unknown> = { resources: { memoryMb: 2048 } }) {
  const apply = {
    load: vi.fn().mockResolvedValue(current),
    actualOf: vi.fn().mockReturnValue(actual),
    snapshotOf: vi.fn((row: { configSnapshot: unknown }) => row.configSnapshot ?? null),
    apply: vi.fn().mockResolvedValue(undefined),
    applyFile: vi.fn().mockResolvedValue(undefined),
    recordOverrides: vi.fn().mockResolvedValue([]),
  };
  const configRepo = {
    findById: vi.fn().mockResolvedValue({ ...stackRow, services: [{ id: 'svc-1', name: 'api', configKey: null, configOverrides: [] }] }),
    findByRepoBranch: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue(stackRow),
    linkService: vi.fn().mockResolvedValue(undefined),
    unlinkService: vi.fn().mockResolvedValue(undefined),
    deleteIfEmpty: vi.fn().mockResolvedValue(undefined),
  };
  const source = { headSha: vi.fn().mockResolvedValue('def5678'), read: vi.fn().mockResolvedValue('{"deploy":{"replicas":2}}') };
  const registry = { reconcileServer: vi.fn().mockResolvedValue(undefined) };
  const activity = { record: vi.fn().mockResolvedValue(undefined) };
  const service = new ServiceConfigService(configRepo as never, apply as never, source as never, registry as never, activity as never);
  return { service, apply, configRepo, source, registry };
}

describe('ServiceConfigService.status', () => {
  it('lists each override with the file value and the current value', async () => {
    const { service } = build();
    const status = await service.status('org-1', 'svc-1');
    expect(status.linked).toBe(true);
    expect(status.inFile).toBe(true);
    expect(status.overrides).toEqual([{ path: 'resources.memoryMb', fileValue: 1024, currentValue: 2048 }]);
    expect(status.missingSecrets).toEqual(['TOKEN']);
    expect(status.stack?.path).toBe('berth.json');
  });

  it('reports an unmanaged service', async () => {
    const { service } = build(state({ configStackId: null, configStack: null, configSnapshot: null, configOverrides: [] }));
    expect(await service.status('org-1', 'svc-1')).toEqual({ linked: false, inFile: false, overrides: [], missingSecrets: [] });
  });

  it('reports a service the file stopped declaring', async () => {
    const { service } = build(state({ configSnapshot: null, configOverrides: [] }));
    expect((await service.status('org-1', 'svc-1')).inFile).toBe(false);
  });
});

describe('ServiceConfigService.revert', () => {
  it('puts the chosen override back to the file value', async () => {
    const { service, apply, registry } = build(state({ configOverrides: ['resources.memoryMb', 'env.A'] }));

    await service.revert(user, 'svc-1', ['resources.memoryMb']);

    const desired = apply.apply.mock.calls[0][2];
    expect(desired.resources.memoryMb).toBe(1024);
    expect(apply.recordOverrides).toHaveBeenCalled();
    expect(registry.reconcileServer).toHaveBeenCalledWith('srv-1');
  });

  it('refuses a service no file manages', async () => {
    const { service } = build(state({ configSnapshot: null }));
    await expect(service.revert(user, 'svc-1')).rejects.toThrow(BadRequestException);
  });
});

describe('ServiceConfigService.link', () => {
  it('links a git service to the berth.json at its branch head and applies it', async () => {
    const unlinked = state({ configStackId: null, configStack: null, configSnapshot: null, configOverrides: [] });
    const { service, configRepo, apply, source } = build(unlinked);

    await service.link(user, 'svc-1', undefined);

    expect(source.read).toHaveBeenCalledWith('org-1', 'acme/app', 'def5678', 'berth.json');
    expect(configRepo.create).toHaveBeenCalledWith(expect.objectContaining({ mode: 'single', lastSha: 'def5678' }));
    expect(configRepo.linkService).toHaveBeenCalledWith('org-1', 'svc-1', { configStackId: 'stack-1', configKey: null, configSnapshot: { deploy: { replicas: 2 } } });
    expect(apply.applyFile).toHaveBeenCalledWith('org-1', 'svc-1', { deploy: { replicas: 2 } });
  });

  it('finds the service by name in a multi-service file and joins its stack', async () => {
    const unlinked = state({ configStackId: null, configStack: null, configSnapshot: null, configOverrides: [] });
    const { service, configRepo, source } = build(unlinked);
    source.read.mockResolvedValue('{"services":{"api":{},"db":{"template":"postgres"}}}');
    configRepo.findByRepoBranch.mockResolvedValue([{ ...stackRow, mode: 'multi', services: [{ id: 'svc-db', configKey: 'db' }] }]);

    await service.link(user, 'svc-1', undefined);

    expect(configRepo.create).not.toHaveBeenCalled();
    expect(configRepo.linkService).toHaveBeenCalledWith('org-1', 'svc-1', expect.objectContaining({ configKey: 'api' }));
  });

  it('refuses a multi-service file without this service', async () => {
    const unlinked = state({ configStackId: null, configStack: null, configSnapshot: null, configOverrides: [] });
    const { service, source } = build(unlinked);
    source.read.mockResolvedValue('{"services":{"web":{}}}');
    await expect(service.link(user, 'svc-1', undefined)).rejects.toThrow(/api/);
  });

  it('refuses an image service and a service already linked', async () => {
    await expect(build(state({ sourceKind: 'image', configStackId: null })).service.link(user, 'svc-1', undefined)).rejects.toThrow(/repository/);
    await expect(build().service.link(user, 'svc-1', undefined)).rejects.toThrow(/already/);
  });

  it('undoes the link when the file cannot be applied', async () => {
    const unlinked = state({ configStackId: null, configStack: null, configSnapshot: null, configOverrides: [] });
    const { service, apply, configRepo } = build(unlinked);
    apply.applyFile.mockRejectedValue(new BadRequestException('api: capacity'));

    await expect(service.link(user, 'svc-1', undefined)).rejects.toThrow(/capacity/);
    expect(configRepo.unlinkService).toHaveBeenCalledWith('org-1', 'svc-1');
    expect(configRepo.deleteIfEmpty).toHaveBeenCalledWith('stack-1');
  });
});

describe('ServiceConfigService.unlink', () => {
  it('stops following the file and drops an empty stack', async () => {
    const { service, configRepo } = build();
    await service.unlink(user, 'svc-1');
    expect(configRepo.unlinkService).toHaveBeenCalledWith('org-1', 'svc-1');
    expect(configRepo.deleteIfEmpty).toHaveBeenCalledWith('stack-1');
  });
});

describe('ServiceConfigService.export', () => {
  it('writes the file with the panel overrides folded in', async () => {
    const { service } = build();
    const exported = await service.export('org-1', 'svc-1');
    const parsed = BerthConfigParser.parse(exported.text);
    expect(parsed.ok).toBe(true);
    expect(exported.path).toBe('berth.json');
    expect(JSON.parse(exported.text).resources.memoryMb).toBe(2048);
  });

  it('writes the current settings of an unmanaged service', async () => {
    const { service } = build(state({ configStackId: null, configStack: null, configSnapshot: null }), { image: 'redis:7' });
    const exported = await service.export('org-1', 'svc-1');
    expect(JSON.parse(exported.text).image).toBe('redis:7');
    expect(exported.mode).toBe('single');
  });
});
