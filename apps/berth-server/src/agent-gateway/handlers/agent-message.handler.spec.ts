import { describe, expect, it, vi } from 'vitest';
import { DeploymentStatus } from '@prisma/client';
import { AgentMessageHandler } from './agent-message.handler';

function build(options: { service?: object | null; deployment?: object | null; pending?: object[] } = {}) {
  const telemetry = { appendLog: vi.fn() };
  const prisma = {
    service: {
      findUnique: vi.fn().mockResolvedValue({ serverId: 'srv' }),
      findFirst: vi.fn().mockResolvedValue(
        options.service === undefined ? { orgId: 'org1', name: 'web' } : options.service,
      ),
    },
    deployment: {
      findMany: vi.fn().mockResolvedValue(
        options.pending ??
          (options.deployment === null
            ? []
            : [options.deployment ?? { id: 'dep1', commitSha: null, createdAt: new Date(Date.now() - 12_000) }]),
      ),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
  };
  const notifications = { notify: vi.fn().mockResolvedValue(undefined) };
  const certificateRenewal = { issue: vi.fn().mockResolvedValue(undefined) };
  const autoRollback = { onCrash: vi.fn().mockResolvedValue(false) };
  const volumeUsage = { record: vi.fn().mockResolvedValue(undefined) };
  const edgeTraffic = { record: vi.fn().mockResolvedValue(undefined) };
  const handler = new AgentMessageHandler(
    prisma as never,
    telemetry as never,
    {} as never,
    {} as never,
    {} as never,
    notifications as never,
    {} as never,
    {} as never,
    certificateRenewal as never,
    autoRollback as never,
    volumeUsage as never,
    edgeTraffic as never,
    {} as never,
    {} as never,
  );
  return { handler, prisma, notifications, certificateRenewal, autoRollback, volumeUsage, edgeTraffic };
}

describe('AgentMessageHandler ReconcileResult', () => {
  it('cancels older unfinished deployments once a newer one is settled', async () => {
    const { handler, prisma } = build();
    await handler.handle('srv', { type: 'ReconcileResult', applied: ['svc1'], failed: [] });
    expect(prisma.deployment.updateMany).toHaveBeenCalledWith({
      where: {
        serviceId: 'svc1',
        createdAt: { lt: expect.any(Date) },
        status: { in: [DeploymentStatus.queued, DeploymentStatus.building, DeploymentStatus.deploying] },
      },
      data: { status: DeploymentStatus.canceled },
    });
  });


  it('settles an applied service as live', async () => {
    const { handler, prisma, notifications } = build();
    await handler.handle('srv', { type: 'ReconcileResult', applied: ['svc1'], failed: [] });
    expect(prisma.deployment.update).toHaveBeenCalledWith({
      where: { id: 'dep1' },
      data: expect.objectContaining({ status: DeploymentStatus.live }),
    });
    expect(notifications.notify).toHaveBeenCalledWith(
      'org1',
      expect.objectContaining({ type: 'deployment.succeeded', severity: 'info' }),
    );
  });

  it('settles a failed service as failed and forwards the reason', async () => {
    const { handler, prisma, notifications } = build();
    await handler.handle('srv', {
      type: 'ReconcileResult',
      applied: [],
      failed: [{ serviceId: 'svc1', reason: 'build exploded' }],
    });
    expect(prisma.deployment.update).toHaveBeenCalledWith({
      where: { id: 'dep1' },
      data: expect.objectContaining({ status: DeploymentStatus.failed }),
    });
    const [, payload] = notifications.notify.mock.calls[0];
    expect(payload.type).toBe('deployment.failed');
    expect(payload.detail).toContain('build exploded');
  });

  it('does nothing when no deployment is pending (no-op reconcile)', async () => {
    const { handler, prisma, notifications } = build({ deployment: null });
    await handler.handle('srv', { type: 'ReconcileResult', applied: ['svc1'], failed: [] });
    expect(prisma.deployment.update).not.toHaveBeenCalled();
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('ignores services that belong to another server', async () => {
    const { handler, prisma } = build({ service: null });
    await handler.handle('srv', { type: 'ReconcileResult', applied: ['svc1'], failed: [] });
    expect(prisma.deployment.update).not.toHaveBeenCalled();
  });

  it('settles the deployment for the commit the agent built, not a newer push', async () => {
    const createdAt = new Date(Date.now() - 12_000);
    const { handler, prisma } = build({
      pending: [
        { id: 'newer-push', commitSha: 'b'.repeat(40), createdAt },
        { id: 'built', commitSha: 'a'.repeat(40), createdAt },
      ],
    });
    await handler.handle('srv', {
      type: 'ReconcileResult',
      applied: ['svc1'],
      failed: [],
      revisions: { svc1: 'a'.repeat(40) },
    });
    expect(prisma.deployment.update).toHaveBeenCalledTimes(1);
    expect(prisma.deployment.update).toHaveBeenCalledWith({
      where: { id: 'built' },
      data: expect.objectContaining({ status: DeploymentStatus.live }),
    });
  });

  it('leaves a newer push pending when the reconcile built an older commit', async () => {
    const { handler, prisma } = build({
      pending: [{ id: 'newer-push', commitSha: 'b'.repeat(40), createdAt: new Date() }],
    });
    await handler.handle('srv', {
      type: 'ReconcileResult',
      applied: ['svc1'],
      failed: [],
      revisions: { svc1: 'a'.repeat(40) },
    });
    expect(prisma.deployment.update).not.toHaveBeenCalled();
  });

  it('only looks at deployments that are still in flight', async () => {
    const { handler, prisma } = build();
    await handler.handle('srv', { type: 'ReconcileResult', applied: ['svc1'], failed: [] });
    const where = prisma.deployment.findMany.mock.calls[0][0].where;
    expect(where.status.in).toEqual([
      DeploymentStatus.queued,
      DeploymentStatus.building,
      DeploymentStatus.deploying,
    ]);
  });
});

describe('AgentMessageHandler BuildProgress', () => {
  it('moves a queued deployment to building when the agent starts it', async () => {
    const { handler, prisma } = build();
    await handler.handle('srv', { type: 'BuildProgress', serviceId: 'svc1', stage: 'build', logChunk: '==> Build started' });
    expect(prisma.deployment.updateMany).toHaveBeenCalledWith({
      where: { serviceId: 'svc1', status: DeploymentStatus.queued },
      data: { status: DeploymentStatus.building },
    });
  });

  it('leaves it queued while the agent waits for a build slot', async () => {
    const { handler, prisma } = build();
    await handler.handle('srv', { type: 'BuildProgress', serviceId: 'svc1', stage: 'build', logChunk: '==> Waiting for a free build slot' });
    expect(prisma.deployment.updateMany).not.toHaveBeenCalled();
  });
});

describe('AgentMessageHandler ownership', () => {
  it('ignores a message about a service on another server', async () => {
    const { handler, prisma } = build();
    await handler.handle('intruder', { type: 'BuildProgress', serviceId: 'svc1', stage: 'build', logChunk: '==> Build started' });
    expect(prisma.deployment.updateMany).not.toHaveBeenCalled();
  });
});

describe('AgentMessageHandler CertificateRenewal', () => {
  it('hands the CSR to the renewal service for the authenticated server', async () => {
    const { handler, certificateRenewal } = build();
    await handler.handle('srv', { type: 'CertificateRenewal', csr: 'CSR-PEM' });
    expect(certificateRenewal.issue).toHaveBeenCalledWith('srv', 'CSR-PEM');
  });
});

describe('AgentMessageHandler VolumeUsage', () => {
  it('hands volume readings to the usage service for that server', async () => {
    const { handler, volumeUsage } = build();
    const volumes = [{ name: 'data', usedMb: 100, totalMb: 1000 }];
    await handler.handle('srv-1', { type: 'VolumeUsage', volumes });
    expect(volumeUsage.record).toHaveBeenCalledWith('srv-1', volumes);
  });
});

describe('AgentMessageHandler EdgeStats', () => {
  it('hands traffic summaries to the edge traffic service for that server', async () => {
    const { handler, edgeTraffic } = build();
    const entries = [{ domain: 'a.example.com', requests: 10, status4xx: 1, status5xx: 0, p95Ms: 20 }];
    await handler.handle('srv-1', { type: 'EdgeStats', entries });
    expect(edgeTraffic.record).toHaveBeenCalledWith('srv-1', entries);
  });
});
