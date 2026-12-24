import { Injectable } from '@nestjs/common';
import type { Prisma, StatusPage } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class StatusPageRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(orgId: string): Promise<StatusPage[]> {
    return this.prisma.statusPage.findMany({ where: { orgId }, orderBy: { createdAt: 'asc' } });
  }

  findById(orgId: string, id: string): Promise<StatusPage | null> {
    return this.prisma.statusPage.findFirst({ where: { id, orgId } });
  }

  findPublishedBySlug(slug: string): Promise<StatusPage | null> {
    return this.prisma.statusPage.findFirst({ where: { slug, published: true } });
  }

  findPublishedByDomain(domain: string): Promise<StatusPage | null> {
    return this.prisma.statusPage.findFirst({ where: { domain, published: true } });
  }

  services(orgId: string, ids: string[]) {
    return this.prisma.service.findMany({
      where: { orgId, id: { in: ids } },
      select: { id: true, name: true, state: true, server: { select: { status: true } } },
    });
  }

  countServices(orgId: string, ids: string[]): Promise<number> {
    return this.prisma.service.count({ where: { orgId, id: { in: ids } } });
  }

  localServer(orgId: string): Promise<{ id: string; ip: string } | null> {
    return this.prisma.server.findFirst({ where: { orgId, isLocal: true }, select: { id: true, ip: true } });
  }

  /** True when the panel or an application already answers on this domain. */
  async domainInUse(domain: string): Promise<boolean> {
    const [panels, proxies] = await Promise.all([
      this.prisma.organization.count({ where: { panelDomain: domain } }),
      this.prisma.proxyHost.count({ where: { domain } }),
    ]);
    return panels + proxies > 0;
  }

  create(data: Prisma.StatusPageUncheckedCreateInput): Promise<StatusPage> {
    return this.prisma.statusPage.create({ data });
  }

  update(id: string, data: Prisma.StatusPageUncheckedUpdateInput): Promise<StatusPage> {
    return this.prisma.statusPage.update({ where: { id }, data });
  }

  async delete(orgId: string, id: string): Promise<void> {
    await this.prisma.statusPage.deleteMany({ where: { id, orgId } });
  }
}
