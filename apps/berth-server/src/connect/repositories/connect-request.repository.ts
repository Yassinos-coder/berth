import { Injectable } from '@nestjs/common';
import type { ApiTokenScope, ConnectRequest } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class ConnectRequestRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: {
    userCodeHash: string;
    deviceSecretHash: string;
    clientName: string;
    requestedScope: ApiTokenScope;
    expiresAt: Date;
  }): Promise<ConnectRequest> {
    return this.prisma.connectRequest.create({ data });
  }

  findByUserCodeHash(userCodeHash: string): Promise<ConnectRequest | null> {
    return this.prisma.connectRequest.findUnique({ where: { userCodeHash } });
  }

  findByDeviceSecretHash(deviceSecretHash: string): Promise<ConnectRequest | null> {
    return this.prisma.connectRequest.findUnique({ where: { deviceSecretHash } });
  }

  /** Only a pending, unexpired request can be approved: the where clause makes it race-free. */
  async approve(
    id: string,
    grant: { orgId: string; userId: string; scope: ApiTokenScope; days: number | null },
  ): Promise<boolean> {
    const result = await this.prisma.connectRequest.updateMany({
      where: { id, status: 'pending', expiresAt: { gt: new Date() } },
      data: {
        status: 'approved',
        orgId: grant.orgId,
        userId: grant.userId,
        grantedScope: grant.scope,
        grantedDays: grant.days,
      },
    });
    return result.count > 0;
  }

  async deny(id: string): Promise<boolean> {
    const result = await this.prisma.connectRequest.updateMany({
      where: { id, status: 'pending' },
      data: { status: 'denied' },
    });
    return result.count > 0;
  }

  /** Exactly one poll wins this, so a token is handed out once. */
  async consume(id: string): Promise<boolean> {
    const result = await this.prisma.connectRequest.updateMany({
      where: { id, status: 'approved' },
      data: { status: 'consumed' },
    });
    return result.count > 0;
  }

  async deleteExpiredBefore(cutoff: Date): Promise<void> {
    await this.prisma.connectRequest.deleteMany({ where: { expiresAt: { lt: cutoff } } });
  }
}
