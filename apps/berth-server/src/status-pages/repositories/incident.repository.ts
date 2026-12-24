import { Injectable } from '@nestjs/common';
import type { IncidentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const WITH_TIMELINE = {
  statusPage: { select: { title: true } },
  updates: { orderBy: { createdAt: 'desc' } },
} satisfies Prisma.StatusIncidentInclude;

export type IncidentRecord = Prisma.StatusIncidentGetPayload<{ include: typeof WITH_TIMELINE }>;

@Injectable()
export class IncidentRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(orgId: string): Promise<IncidentRecord[]> {
    return this.prisma.statusIncident.findMany({
      where: { orgId },
      include: WITH_TIMELINE,
      orderBy: [{ resolved: 'asc' }, { createdAt: 'desc' }],
      take: 100,
    });
  }

  /** Every open incident, plus those resolved since `since`. */
  listPublic(statusPageId: string, since: Date): Promise<IncidentRecord[]> {
    return this.prisma.statusIncident.findMany({
      where: { statusPageId, OR: [{ resolved: false }, { resolvedAt: { gte: since } }] },
      include: WITH_TIMELINE,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  findById(orgId: string, id: string): Promise<IncidentRecord | null> {
    return this.prisma.statusIncident.findFirst({ where: { id, orgId }, include: WITH_TIMELINE });
  }

  create(data: Prisma.StatusIncidentUncheckedCreateInput): Promise<IncidentRecord> {
    return this.prisma.statusIncident.create({ data, include: WITH_TIMELINE });
  }

  addUpdate(id: string, status: IncidentStatus, message: string, resolvedAt: Date | null): Promise<IncidentRecord> {
    return this.prisma.statusIncident.update({
      where: { id },
      data: { status, resolved: status === 'resolved', resolvedAt, updates: { create: { status, message } } },
      include: WITH_TIMELINE,
    });
  }

  update(id: string, data: Prisma.StatusIncidentUncheckedUpdateInput): Promise<IncidentRecord> {
    return this.prisma.statusIncident.update({ where: { id }, data, include: WITH_TIMELINE });
  }

  async delete(orgId: string, id: string): Promise<void> {
    await this.prisma.statusIncident.deleteMany({ where: { id, orgId } });
  }
}
