import { describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { GithubWebhookController } from './github-webhook.controller';

const SECRET = 'hook-secret';
const SHA = 'd'.repeat(40);

function build(sync: { failed?: Map<string, string>; created?: string[]; serverIds?: string[] } = {}) {
  const prisma = {
    service: {
      findMany: vi.fn().mockResolvedValue([{ id: 'svc-1', configStack: null, autoDeploy: true, watchPaths: [] }]),
      update: vi.fn().mockResolvedValue({}),
    },
    deployment: { create: vi.fn().mockResolvedValue({}) },
  };
  const agents = {
    reconcileForService: vi.fn().mockResolvedValue(undefined),
    reconcileServer: vi.fn().mockResolvedValue(undefined),
  };
  const configSync = {
    syncForPush: vi.fn().mockResolvedValue({
      failed: sync.failed ?? new Map(),
      created: sync.created ?? [],
      applied: [],
      serverIds: sync.serverIds ?? [],
    }),
  };
  const controller = new GithubWebhookController(
    { webhookSecret: vi.fn().mockResolvedValue(SECRET) } as never,
    { findByInstallationId: vi.fn().mockResolvedValue({ orgId: 'org-1' }) } as never,
    prisma as never,
    agents as never,
    {} as never,
    configSync as never,
  );
  return { controller, prisma, agents, configSync };
}

function push(commits?: Array<{ modified: string[] }>) {
  const body = {
    ...(commits ? { commits } : {}),
    ref: 'refs/heads/production',
    after: SHA,
    installation: { id: 7 },
    repository: { full_name: 'acme/app' },
    head_commit: { message: 'Ship it' },
    sender: { login: 'dev' },
  };
  const rawBody = Buffer.from(JSON.stringify(body));
  const signature = `sha256=${createHmac('sha256', SECRET).update(rawBody).digest('hex')}`;
  return { request: { body, rawBody } as never, signature };
}

describe('GithubWebhookController push', () => {
  it('records the pushed commit on a new deployment without touching the container state', async () => {
    const { controller, prisma, agents } = build();
    const { request, signature } = push();

    await controller.receive(request, signature, 'push');

    expect(prisma.service.update).toHaveBeenCalledWith({
      where: { id: 'svc-1' },
      data: { specHash: SHA, rollbackCommitSha: null },
    });
    expect(prisma.deployment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ commitSha: SHA, commitMessage: 'Ship it', branch: 'production' }),
    });
    expect(agents.reconcileForService).toHaveBeenCalledWith('svc-1', true);
  });

  it('reads berth.json at the pushed commit before deploying', async () => {
    const { controller, configSync } = build();
    const { request, signature } = push();

    await controller.receive(request, signature, 'push');

    expect(configSync.syncForPush).toHaveBeenCalledWith('org-1', 'acme/app', 'production', SHA, expect.objectContaining({ orgId: 'org-1' }));
  });

  it('fails the deploy with the reason when berth.json is rejected, and builds nothing', async () => {
    const { controller, prisma, agents } = build({ failed: new Map([['svc-1', 'berth.json is invalid: resources.memoryMb: Too small']]) });
    prisma.service.findMany.mockResolvedValue([{ id: 'svc-1', configStack: { path: 'berth.json' }, autoDeploy: true, watchPaths: [] }]);
    const { request, signature } = push();

    await controller.receive(request, signature, 'push');

    expect(prisma.deployment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ status: 'failed', configPath: 'berth.json', configError: expect.stringMatching(/memoryMb/) }),
    });
    expect(prisma.service.update).not.toHaveBeenCalled();
    expect(agents.reconcileForService).not.toHaveBeenCalled();
  });

  it('does not deploy twice a service the push just created from berth.json', async () => {
    const { controller, prisma, agents } = build({ created: ['svc-1'], serverIds: ['srv-1'] });
    const { request, signature } = push();

    await controller.receive(request, signature, 'push');

    expect(prisma.deployment.create).not.toHaveBeenCalled();
    expect(agents.reconcileServer).toHaveBeenCalledWith('srv-1');
  });

  it('skips a service whose auto-deploy is off', async () => {
    const { controller, prisma, agents } = build();
    prisma.service.findMany.mockResolvedValue([{ id: 'svc-1', configStack: null, autoDeploy: false, watchPaths: [] }]);
    const { request, signature } = push();

    await controller.receive(request, signature, 'push');

    expect(prisma.deployment.create).not.toHaveBeenCalled();
    expect(agents.reconcileForService).not.toHaveBeenCalled();
  });

  it('skips a service when the push changes none of its watched paths, and deploys one that does', async () => {
    const { controller, prisma, agents } = build();
    prisma.service.findMany.mockResolvedValue([
      { id: 'db', configStack: null, autoDeploy: true, watchPaths: ['infra/postgres/'] },
      { id: 'api', configStack: null, autoDeploy: true, watchPaths: ['apps/server/'] },
    ]);
    const { request, signature } = push([{ modified: ['apps/server/src/main.ts'] }]);

    await controller.receive(request, signature, 'push');

    expect(agents.reconcileForService).toHaveBeenCalledTimes(1);
    expect(agents.reconcileForService).toHaveBeenCalledWith('api', true);
  });
});
