import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { UptimeSample } from '../interfaces';

@Injectable()
export class UptimeRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Services shown on a published page: the only ones whose history anyone can see. */
  async watched() {
    const pages = await this.prisma.statusPage.findMany({ where: { published: true }, select: { serviceIds: true } });
    const ids = [...new Set(pages.flatMap((page) => page.serviceIds))];
    if (!ids.length) return [];
    return this.prisma.service.findMany({
      where: { id: { in: ids } },
      select: { id: true, state: true, lastDeployedAt: true, server: { select: { status: true } } },
    });
  }

  history(serviceIds: string[], since: Date) {
    return this.prisma.serviceUptimeDay.findMany({ where: { serviceId: { in: serviceIds }, day: { gte: since } } });
  }

  async checks(serviceId: string, take: number) {
    const latest = await this.prisma.serviceUptimeCheck.findMany({
      where: { serviceId },
      orderBy: { at: 'desc' },
      take,
      select: { at: true, health: true },
    });
    return latest.reverse();
  }

  /** Writes the minute's check and counts it into the day. Only full health counts as up. */
  async record(at: Date, day: Date, samples: UptimeSample[]): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.serviceUptimeCheck.createMany({ data: samples.map((sample) => ({ ...sample, at })) }),
      ...samples.map(({ serviceId, health }) => {
        const up = health === 'operational';
        return this.prisma.serviceUptimeDay.upsert({
          where: { serviceId_day: { serviceId, day } },
          create: { serviceId, day, upMinutes: up ? 1 : 0, downMinutes: up ? 0 : 1 },
          update: up ? { upMinutes: { increment: 1 } } : { downMinutes: { increment: 1 } },
        });
      }),
    ]);
  }

  async prune(daysBefore: Date, checksBefore: Date): Promise<void> {
    await this.prisma.serviceUptimeDay.deleteMany({ where: { day: { lt: daysBefore } } });
    await this.prisma.serviceUptimeCheck.deleteMany({ where: { at: { lt: checksBefore } } });
  }
}
