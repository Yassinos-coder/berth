import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class PanelHttpRepository {
  constructor(private readonly prisma: PrismaService) {}

  get(orgId: string) {
    return this.prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      select: { id: true, panelDomain: true, panelHttpEnabled: true },
    });
  }

  async getLocal() {
    const host = await this.prisma.server.findFirst({
      where: { isLocal: true },
      select: { org: { select: { id: true, panelDomain: true, panelHttpEnabled: true } } },
    });
    return host?.org ?? null;
  }

  async update(orgId: string, enabled: boolean, verifiedDomain: string | null) {
    return this.prisma.$transaction(async (transaction) => {
      const local = await transaction.server.findFirst({ where: { orgId, isLocal: true }, select: { id: true } });
      if (!local) throw new NotFoundException('Could not identify the panel host');
      // Compare the verified domain in the write so a concurrent change cannot lock out the owner.
      const updated = await transaction.organization.updateMany({
        where: { id: orgId, ...(enabled ? {} : { panelDomain: verifiedDomain }) },
        data: { panelHttpEnabled: enabled },
      });
      if (!updated.count) throw new ConflictException('Panel domain changed; try again');
      await transaction.activity.create({ data: {
        orgId, kind: 'system', actor: 'system',
        title: `Panel HTTP access ${enabled ? 'enabled' : 'disabled'}`,
        detail: enabled ? 'Direct HTTP access is available.' : 'The panel requires its configured HTTPS domain.',
      } });
      return transaction.organization.findUniqueOrThrow({
        where: { id: orgId }, select: { id: true, panelDomain: true, panelHttpEnabled: true },
      });
    });
  }

  async isStatusDomain(orgId: string, domain: string): Promise<boolean> {
    return (await this.prisma.statusPage.count({ where: { orgId, domain, published: true } })) > 0;
  }
}
