import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DeploymentStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const SWEEP_MS = 10 * 60_000;
// The slowest real build seen took about an hour, so anything unfinished after
// three hours was lost: the agent restarted, a report never arrived, or the
// commit was replaced before it ran.
export const STALE_DEPLOYMENT_MS = 3 * 3600_000;

/** Closes deployments that can no longer finish, so the queue never shows a build that is not running. */
@Injectable()
export class DeploymentSweeperService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DeploymentSweeperService.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    void this.sweep();
    this.timer = setInterval(() => void this.sweep(), SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async sweep(now = Date.now()): Promise<number> {
    const result = await this.prisma.deployment
      .updateMany({
        where: {
          createdAt: { lt: new Date(now - STALE_DEPLOYMENT_MS) },
          status: { in: [DeploymentStatus.queued, DeploymentStatus.building, DeploymentStatus.deploying] },
        },
        data: { status: DeploymentStatus.canceled },
      })
      .catch((error: unknown) => {
        this.logger.warn(`deployment sweep failed: ${error instanceof Error ? error.message : 'unknown'}`);
        return { count: 0 };
      });
    if (result.count > 0) this.logger.log(`canceled ${result.count} stale deployment(s)`);
    return result.count;
  }
}
