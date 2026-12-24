import { Injectable } from '@nestjs/common';
import { MemberStatus, Prisma, Role, SsoIdentity, SsoProvider, User } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export type IdentityWithUser = SsoIdentity & { user: User };

@Injectable()
export class SsoRepository {
  constructor(private readonly prisma: PrismaService) {}

  findEnabled(): Promise<SsoProvider | null> {
    return this.prisma.ssoProvider.findFirst({ where: { enabled: true }, orderBy: { createdAt: 'asc' } });
  }

  findByOrg(orgId: string): Promise<SsoProvider | null> {
    return this.prisma.ssoProvider.findUnique({ where: { orgId } });
  }

  async panelDomain(orgId?: string): Promise<string | null> {
    const org = await this.prisma.organization.findFirst({
      where: orgId ? { id: orgId } : { panelDomain: { not: null } },
      select: { panelDomain: true },
    });
    return org?.panelDomain ?? null;
  }

  findIdentity(providerId: string, subject: string): Promise<IdentityWithUser | null> {
    return this.prisma.ssoIdentity.findUnique({
      where: { providerId_subject: { providerId, subject } },
      include: { user: true },
    });
  }

  findUserByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  createUser(data: { orgId: string; email: string; name: string; role: Role; passwordHash: string }): Promise<User> {
    return this.prisma.user.create({ data: { ...data, status: MemberStatus.active } });
  }

  updateUser(id: string, data: Prisma.UserUpdateInput): Promise<User> {
    return this.prisma.user.update({ where: { id }, data });
  }

  link(data: { providerId: string; userId: string; subject: string; managed: boolean }): Promise<SsoIdentity> {
    return this.prisma.ssoIdentity.create({ data });
  }

  async touch(identityId: string): Promise<void> {
    await this.prisma.ssoIdentity.update({ where: { id: identityId }, data: { lastLoginAt: new Date() } });
  }

  upsert(orgId: string, data: Omit<Prisma.SsoProviderUncheckedCreateInput, 'orgId'>): Promise<SsoProvider> {
    return this.prisma.ssoProvider.upsert({ where: { orgId }, create: { ...data, orgId }, update: data });
  }

  /** Subjects only mean something to the issuer that issued them. */
  async forgetIdentities(providerId: string): Promise<void> {
    await this.prisma.ssoIdentity.deleteMany({ where: { providerId } });
  }

  async delete(orgId: string): Promise<void> {
    await this.prisma.ssoProvider.deleteMany({ where: { orgId } });
  }
}
