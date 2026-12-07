import { describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { GithubWebhookController } from './github-webhook.controller';

const SECRET = 'hook-secret';
const SHA = 'd'.repeat(40);

function build() {
  const prisma = {
    service: {
      findMany: vi.fn().mockResolvedValue([{ id: 'svc-1' }]),
      update: vi.fn().mockResolvedValue({}),
    },
    deployment: { create: vi.fn().mockResolvedValue({}) },
  };
  const agents = { reconcileForService: vi.fn().mockResolvedValue(undefined) };
  const controller = new GithubWebhookController(
    { webhookSecret: vi.fn().mockResolvedValue(SECRET) } as never,
    { findByInstallationId: vi.fn().mockResolvedValue({ orgId: 'org-1' }) } as never,
    prisma as never,
    agents as never,
    {} as never,
  );
  return { controller, prisma, agents };
}

function push() {
  const body = {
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
});
