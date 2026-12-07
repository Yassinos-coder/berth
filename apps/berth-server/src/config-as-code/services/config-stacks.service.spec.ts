import { describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { ConfigStacksService } from './config-stacks.service';

const user = { id: 'user-1', orgId: 'org-1', role: 'owner' } as never;

const MULTI = JSON.stringify({
  services: {
    api: { env: { DB: '${{ db.DATABASE_URL }}' }, secrets: ['TOKEN'] },
    db: { template: 'postgres' },
  },
});

function build(text: string | null = MULTI) {
  const stackRow = { id: 'stack-1', orgId: 'org-1', serverId: 'srv-1', services: [], path: 'berth.json', mode: 'multi' };
  const configRepo = {
    serverExists: vi.fn().mockResolvedValue(true),
    environmentExists: vi.fn().mockResolvedValue(true),
    existingNames: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue(stackRow),
    findById: vi.fn().mockResolvedValue(stackRow),
    delete: vi.fn().mockResolvedValue(undefined),
  };
  const source = {
    headSha: vi.fn().mockResolvedValue('abc1234'),
    read: vi.fn().mockResolvedValue(text),
  };
  let next = 0;
  const creator = {
    create: vi.fn().mockImplementation(async () => `svc-${++next}`),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  const registry = { reconcileServer: vi.fn().mockResolvedValue(undefined) };
  const activity = { record: vi.fn().mockResolvedValue(undefined) };
  const service = new ConfigStacksService(
    configRepo as never,
    source as never,
    {} as never,
    creator as never,
    registry as never,
    activity as never,
  );
  return { service, configRepo, source, creator, registry };
}

const fromRepo = {
  serverId: 'srv-1',
  repo: 'acme/app',
  branch: 'main',
  services: [{ key: 'api', secrets: [{ key: 'TOKEN', value: 't' }] }],
};

describe('ConfigStacksService.create', () => {
  it('reads the file at the branch head and creates its services in dependency order', async () => {
    const { service, source, creator, configRepo, registry } = build();

    await service.create(user, fromRepo);

    expect(source.read).toHaveBeenCalledWith('org-1', 'acme/app', 'abc1234', 'berth.json');
    expect(configRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ repo: 'acme/app', branch: 'main', path: 'berth.json', mode: 'multi', lastSha: 'abc1234' }),
    );
    expect(creator.create.mock.calls.map((call) => call[2].key)).toEqual(['db', 'api']);
    expect(creator.create.mock.calls[1][3]).toEqual({ name: 'api', secrets: [{ key: 'TOKEN', value: 't' }], patch: undefined });
    expect(registry.reconcileServer).toHaveBeenCalledTimes(1);
  });

  it('reports every problem of an invalid file with its path', async () => {
    const { service, creator } = build('{"resources":{"cpu":1}}');

    const error = await service.create(user, { ...fromRepo, services: [{ name: 'api' }] }).catch((caught) => caught);

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse().errors[0].path).toBe('resources');
    expect(creator.create).not.toHaveBeenCalled();
  });

  it('refuses a missing file', async () => {
    const { service } = build(null);
    await expect(service.create(user, fromRepo)).rejects.toThrow(/not found/);
  });

  it('refuses names already used on the server', async () => {
    const { service, configRepo, creator } = build();
    configRepo.existingNames.mockResolvedValue(['db']);
    await expect(service.create(user, fromRepo)).rejects.toThrow(/db/);
    expect(creator.create).not.toHaveBeenCalled();
  });

  it('refuses to start while a secret has no value', async () => {
    const { service, creator } = build();
    await expect(service.create(user, { ...fromRepo, services: [] })).rejects.toThrow(/TOKEN/);
    expect(creator.create).not.toHaveBeenCalled();
  });

  it('skips services the user left out', async () => {
    const { service, creator } = build();
    await service.create(user, { ...fromRepo, services: [...fromRepo.services, { key: 'db', skip: true }] });
    expect(creator.create.mock.calls.map((call) => call[2].key)).toEqual(['api']);
  });

  it('removes what it created and the stack when one service fails', async () => {
    const { service, creator, configRepo } = build();
    creator.create
      .mockResolvedValueOnce('svc-db')
      .mockRejectedValueOnce(new BadRequestException('api: capacity'));

    await expect(service.create(user, fromRepo)).rejects.toThrow(/capacity/);

    expect(creator.remove).toHaveBeenCalledWith('org-1', 'svc-db');
    expect(configRepo.delete).toHaveBeenCalledWith('org-1', 'stack-1');
  });

  it('needs a name for a single-service file and passes edited settings as a patch', async () => {
    const { service, creator } = build('{"resources":{"memoryMb":512}}');

    await expect(service.create(user, { serverId: 'srv-1', repo: 'acme/app', branch: 'main' })).rejects.toThrow(/name/);

    await service.create(user, {
      serverId: 'srv-1',
      repo: 'acme/app',
      branch: 'main',
      services: [{ name: 'web', overrides: { resources: { memoryMb: 2048 } } }],
    });
    expect(creator.create).toHaveBeenCalledWith(user, expect.anything(), expect.objectContaining({ key: null }), {
      name: 'web',
      secrets: [],
      patch: { resources: { memoryMb: 2048 } },
    });
  });

  it('rejects edited settings that break the schema', async () => {
    const { service } = build('{}');
    await expect(
      service.create(user, { serverId: 'srv-1', repo: 'acme/app', branch: 'main', services: [{ name: 'web', overrides: { resources: { memoryMb: 1 } } }] }),
    ).rejects.toThrow(BadRequestException);
  });

  it('accepts a pasted file without a repository', async () => {
    const { service, source, configRepo } = build();
    await service.create(user, { serverId: 'srv-1', document: '{"image":"nginx:1.27"}', services: [{ name: 'web' }] });
    expect(source.read).not.toHaveBeenCalled();
    expect(configRepo.create).toHaveBeenCalledWith(expect.objectContaining({ repo: null, mode: 'single' }));
  });

  it('refuses a repository and a pasted file together', async () => {
    const { service } = build();
    await expect(service.create(user, { ...fromRepo, document: '{}' })).rejects.toThrow(/either/);
  });

  it('refuses an unknown server', async () => {
    const { service, configRepo } = build();
    configRepo.serverExists.mockResolvedValue(false);
    await expect(service.create(user, fromRepo)).rejects.toThrow(/server/);
  });
});
