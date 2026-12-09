import { Injectable } from '@nestjs/common';
import type { ApiTokenScope, OAuthClient, OAuthGrant } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export type OAuthGrantWithClient = OAuthGrant & { client: OAuthClient };

const MAX_CLIENTS = 500;

@Injectable()
export class OAuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The verified HTTPS domain of this panel, used as the OAuth issuer instead of trusting a Host header. */
  async panelDomain(): Promise<string | null> {
    const host = await this.prisma.server.findFirst({
      where: { isLocal: true },
      select: { org: { select: { panelDomain: true } } },
    });
    return host?.org.panelDomain || null;
  }

  countClients(): Promise<number> {
    return this.prisma.oAuthClient.count();
  }

  /** Registration is open (clients are anonymous), so the table has a hard cap. */
  async createClient(id: string, name: string, redirectUris: string[]): Promise<OAuthClient | null> {
    if ((await this.countClients()) >= MAX_CLIENTS) return null;
    return this.prisma.oAuthClient.create({ data: { id, name, redirectUris } });
  }

  findClient(id: string): Promise<OAuthClient | null> {
    return this.prisma.oAuthClient.findUnique({ where: { id } });
  }

  createGrant(data: {
    clientId: string;
    orgId: string;
    userId: string;
    scope: ApiTokenScope;
    resource?: string;
    redirectUri: string;
    codeHash: string;
    codeChallenge: string;
    codeExpiresAt: Date;
  }): Promise<OAuthGrant> {
    return this.prisma.oAuthGrant.create({ data });
  }

  findGrantByCodeHash(codeHash: string): Promise<OAuthGrantWithClient | null> {
    return this.prisma.oAuthGrant.findUnique({ where: { codeHash }, include: { client: true } });
  }

  findGrantByRefreshHash(refreshHash: string): Promise<OAuthGrantWithClient | null> {
    return this.prisma.oAuthGrant.findUnique({ where: { refreshHash }, include: { client: true } });
  }

  findGrantByPreviousRefreshHash(prevRefreshHash: string): Promise<OAuthGrant | null> {
    return this.prisma.oAuthGrant.findUnique({ where: { prevRefreshHash } });
  }

  /** One redemption wins; a concurrent second one sees count 0. */
  async consumeCode(id: string, codeHash: string): Promise<boolean> {
    const result = await this.prisma.oAuthGrant.updateMany({
      where: { id, codeHash },
      data: { codeHash: null, codeChallenge: null, codeExpiresAt: null },
    });
    return result.count > 0;
  }

  async rotateRefresh(
    id: string,
    currentHash: string | null,
    next: { refreshHash: string; refreshExpiresAt: Date },
  ): Promise<boolean> {
    const result = await this.prisma.oAuthGrant.updateMany({
      where: { id, refreshHash: currentHash },
      data: {
        prevRefreshHash: currentHash,
        refreshHash: next.refreshHash,
        refreshExpiresAt: next.refreshExpiresAt,
        lastUsedAt: new Date(),
      },
    });
    return result.count > 0;
  }

  async deleteGrant(id: string): Promise<void> {
    await this.prisma.oAuthGrant.deleteMany({ where: { id } });
  }

  listGrants(userId: string): Promise<OAuthGrantWithClient[]> {
    return this.prisma.oAuthGrant.findMany({
      where: { userId, refreshHash: { not: null } },
      include: { client: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async deleteUserGrant(userId: string, id: string): Promise<boolean> {
    const result = await this.prisma.oAuthGrant.deleteMany({ where: { id, userId } });
    return result.count > 0;
  }

  async deleteStaleGrants(cutoff: Date): Promise<void> {
    await this.prisma.oAuthGrant.deleteMany({
      where: { refreshHash: null, createdAt: { lt: cutoff } },
    });
  }
}
