import { describe, expect, it, vi } from 'vitest';
import { DeploymentStatus } from '@prisma/client';
import { DeploymentSweeperService, STALE_DEPLOYMENT_MS } from './deployment-sweeper.service';

const NOW = Date.UTC(2026, 11, 22, 22, 0, 0);

function build(count = 2) {
  const prisma = { deployment: { updateMany: vi.fn().mockResolvedValue({ count }) } };
  return { sut: new DeploymentSweeperService(prisma as never), prisma };
}

describe('DeploymentSweeperService', () => {
  it('cancels unfinished deployments older than the stale window', async () => {
    const { sut, prisma } = build();
    expect(await sut.sweep(NOW)).toBe(2);
    expect(prisma.deployment.updateMany).toHaveBeenCalledWith({
      where: {
        createdAt: { lt: new Date(NOW - STALE_DEPLOYMENT_MS) },
        status: { in: [DeploymentStatus.queued, DeploymentStatus.building, DeploymentStatus.deploying] },
      },
      data: { status: DeploymentStatus.canceled },
    });
  });

  it('survives a database error', async () => {
    const { sut, prisma } = build();
    prisma.deployment.updateMany.mockRejectedValue(new Error('down'));
    expect(await sut.sweep(NOW)).toBe(0);
  });
});
