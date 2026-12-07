import { describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { ConfigApplyService } from './config-apply.service';

function state(overrides: Record<string, unknown> = {}) {
  return {
    id: 'svc-1',
    orgId: 'org-1',
    serverId: 'srv-1',
    name: 'api',
    sourceKind: 'git',
    image: null,
    tag: null,
    templateKind: null,
    builder: 'railpack',
    rootDirectory: null,
    dockerfilePath: null,
    buildCommand: null,
    startCommand: null,
    targetPlatform: null,
    releaseCommand: null,
    command: [],
    replicas: 1,
    replicaPolicy: null,
    deployStrategy: 'rolling',
    stopGracePeriodSeconds: 0,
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
    configSnapshot: null,
    configOverrides: [],
    envVars: [] as { key: string; value: string; isSecret: boolean }[],
    proxyHosts: [] as { id: string; domain: string; path: string }[],
    ...overrides,
  };
}

function build(current = state()) {
  const configRepo = {
    findService: vi.fn().mockResolvedValue(current),
    upsertPlainEnv: vi.fn().mockResolvedValue(undefined),
    deleteEnv: vi.fn().mockResolvedValue(undefined),
    createProxyHosts: vi.fn().mockResolvedValue(undefined),
    deleteProxyHosts: vi.fn().mockResolvedValue(undefined),
    isPanelDomain: vi.fn().mockResolvedValue(false),
    domainsTakenElsewhere: vi.fn().mockResolvedValue([]),
    setSnapshot: vi.fn().mockResolvedValue(undefined),
    setOverrides: vi.fn().mockResolvedValue(undefined),
  };
  const services = { updateBuildConfig: vi.fn().mockResolvedValue({ status: 'saved', value: current }) };
  const cipher = { decrypt: (value: string) => value };
  const service = new ConfigApplyService(configRepo as never, services as never, cipher as never);
  return { service, configRepo, services };
}

describe('ConfigApplyService.apply', () => {
  it('writes the settings the file holds to the service', async () => {
    const { service, services } = build();

    await service.apply('org-1', 'svc-1', { deploy: { releaseCommand: 'migrate' }, resources: { memoryMb: 2048 } });

    expect(services.updateBuildConfig).toHaveBeenCalledWith('org-1', 'svc-1', { releaseCommand: 'migrate', memoryMb: 2048 });
  });

  it('skips the column write when nothing changes', async () => {
    const { service, services } = build();
    await service.apply('org-1', 'svc-1', { env: { A: '1' } });
    expect(services.updateBuildConfig).not.toHaveBeenCalled();
  });

  it('refuses limits the server cannot fit', async () => {
    const { service, services } = build();
    services.updateBuildConfig.mockResolvedValue({ status: 'capacity' });
    await expect(service.apply('org-1', 'svc-1', { resources: { memoryMb: 999_999 } })).rejects.toThrow(/capacity/);
  });

  it('refuses a recreate strategy with several replicas', async () => {
    const { service } = build();
    await expect(service.apply('org-1', 'svc-1', { deploy: { strategy: 'recreate', replicas: 3 } })).rejects.toThrow(BadRequestException);
  });

  it('refuses to apply while a listed secret has no value, before writing anything', async () => {
    const { service, services, configRepo } = build();
    await expect(service.apply('org-1', 'svc-1', { secrets: ['TOKEN'], resources: { memoryMb: 2048 } })).rejects.toThrow(/TOKEN/);
    expect(services.updateBuildConfig).not.toHaveBeenCalled();
    expect(configRepo.upsertPlainEnv).not.toHaveBeenCalled();
  });

  it('accepts a secret that has a value', async () => {
    const { service } = build(state({ envVars: [{ key: 'TOKEN', value: 'enc', isSecret: true }] }));
    await expect(service.apply('org-1', 'svc-1', { secrets: ['TOKEN'] })).resolves.toBeUndefined();
  });

  it('writes only env values that changed and removes dropped keys', async () => {
    const { service, configRepo } = build(state({ envVars: [{ key: 'SAME', value: '1', isSecret: false }, { key: 'OLD', value: 'x', isSecret: false }] }));

    await service.apply('org-1', 'svc-1', { env: { SAME: '1', NEW: '2' } }, { envKeys: ['OLD'], domains: [] });

    expect(configRepo.upsertPlainEnv).toHaveBeenCalledWith('svc-1', [{ key: 'NEW', value: '2' }]);
    expect(configRepo.deleteEnv).toHaveBeenCalledWith('svc-1', ['OLD']);
  });

  it('routes new domains to the service port and removes dropped ones', async () => {
    const { service, configRepo } = build(state({ proxyHosts: [{ id: 'h1', domain: 'old.example.com', path: '/' }] }));

    await service.apply('org-1', 'svc-1', { networking: { domains: ['api.example.com', 'example.com/api'] } }, { envKeys: [], domains: ['old.example.com'] });

    expect(configRepo.createProxyHosts).toHaveBeenCalledWith('org-1', 'svc-1', 3000, [
      { domain: 'api.example.com', path: '/' },
      { domain: 'example.com', path: '/api' },
    ]);
    expect(configRepo.deleteProxyHosts).toHaveBeenCalledWith('svc-1', [{ domain: 'old.example.com', path: '/' }]);
  });

  it('refuses domains for a service with no port', async () => {
    const { service } = build(state({ containerPort: null }));
    await expect(service.apply('org-1', 'svc-1', { networking: { domains: ['api.example.com'] } })).rejects.toThrow(/port/);
  });

  it('refuses the panel domain and domains another service uses', async () => {
    const panel = build();
    panel.configRepo.isPanelDomain.mockResolvedValue(true);
    await expect(panel.service.apply('org-1', 'svc-1', { networking: { domains: ['panel.example.com'] } })).rejects.toThrow(/panel/);

    const taken = build();
    taken.configRepo.domainsTakenElsewhere.mockResolvedValue([{ domain: 'api.example.com', path: '/' }]);
    await expect(taken.service.apply('org-1', 'svc-1', { networking: { domains: ['api.example.com'] } })).rejects.toThrow(/already/);
  });
});

describe('ConfigApplyService.applyFile', () => {
  it('keeps panel overrides, applies the rest of the new file and stores it as the snapshot', async () => {
    const current = state({
      memoryMb: 2048,
      configSnapshot: { resources: { cpuCores: 1, memoryMb: 1024 } },
      configOverrides: ['resources.memoryMb'],
    });
    const { service, services, configRepo } = build(current);
    const nextFile = { resources: { cpuCores: 2, memoryMb: 512 } };

    await service.applyFile('org-1', 'svc-1', nextFile);

    expect(services.updateBuildConfig).toHaveBeenCalledWith('org-1', 'svc-1', { cpuCores: 2 });
    expect(configRepo.setSnapshot).toHaveBeenCalledWith('svc-1', nextFile);
  });

  it('removes env keys the new file dropped unless an override keeps them', async () => {
    const current = state({
      envVars: [{ key: 'A', value: '1', isSecret: false }, { key: 'B', value: 'mine', isSecret: false }],
      configSnapshot: { env: { A: '1', B: '2' } },
      configOverrides: ['env.B'],
    });
    const { service, configRepo } = build(current);

    await service.applyFile('org-1', 'svc-1', { env: {} });

    expect(configRepo.deleteEnv).toHaveBeenCalledWith('svc-1', ['A']);
  });
});

describe('ConfigApplyService.recordOverrides', () => {
  it('stores the file settings the service no longer matches', async () => {
    const { service, configRepo } = build(state({ configStackId: 'stack-1', memoryMb: 4096, configSnapshot: { resources: { memoryMb: 1024 }, deploy: { replicas: 1 } } }));
    expect(await service.recordOverrides('org-1', 'svc-1')).toEqual(['resources.memoryMb']);
    expect(configRepo.setOverrides).toHaveBeenCalledWith('svc-1', ['resources.memoryMb']);
  });

  it('ignores replica counts the autoscaler changed', async () => {
    const { service } = build(
      state({
        configStackId: 'stack-1',
        replicas: 3,
        replicaPolicy: { strategy: 'cpu', minReplicas: 1, maxReplicas: 4, targetCpuPct: 70, targetMemoryPct: 70, cooldownSeconds: 60 },
        configSnapshot: { deploy: { replicas: 1 } },
      }),
    );
    expect(await service.recordOverrides('org-1', 'svc-1')).toEqual([]);
  });

  it('does nothing for a service no file manages', async () => {
    const { service, configRepo } = build();
    expect(await service.recordOverrides('org-1', 'svc-1')).toEqual([]);
    expect(configRepo.setOverrides).not.toHaveBeenCalled();
  });
});
