import { Injectable } from '@nestjs/common';
import { Backup, BackupStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const LIST_LIMIT = 500;

@Injectable()
export class BackupRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(orgId: string, subject?: string): Promise<Backup[]> {
    return this.prisma.backup.findMany({
      where: { orgId, subject },
      orderBy: { startedAt: 'desc' },
      take: LIST_LIMIT,
    });
  }

  /** The newest run and the newest good one of every subject. */
  async latestBySubject(orgId: string): Promise<{ latest: Backup[]; succeeded: Backup[] }> {
    const newest = (where: Prisma.BackupWhereInput) =>
      this.prisma.backup.findMany({ where, orderBy: [{ subject: 'asc' }, { startedAt: 'desc' }], distinct: ['subject'] });
    const [latest, succeeded] = await Promise.all([
      newest({ orgId }),
      newest({ orgId, status: BackupStatus.success }),
    ]);
    return { latest, succeeded };
  }

  find(orgId: string, id: string): Promise<Backup | null> {
    return this.prisma.backup.findFirst({ where: { id, orgId } });
  }

  findById(id: string): Promise<Backup | null> {
    return this.prisma.backup.findUnique({ where: { id } });
  }

  save(data: Prisma.BackupUncheckedCreateInput): Promise<Backup> {
    const { id, orgId: _org, serverId: _server, serviceId: _service, ...changes } = data;
    return this.prisma.backup.upsert({ where: { id }, create: data, update: changes });
  }

  async remove(serverId: string, ids: string[]): Promise<void> {
    await this.prisma.backup.deleteMany({ where: { serverId, id: { in: ids } } });
  }
}
