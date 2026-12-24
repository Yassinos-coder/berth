import { Injectable } from '@nestjs/common';
import { BackupDestination, BackupKey, BackupPolicy, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const subjectService = {
  id: true,
  orgId: true,
  name: true,
  serverId: true,
  templateKind: true,
  image: true,
  containerPort: true,
  volumeName: true,
  envVars: { select: { key: true } },
} satisfies Prisma.ServiceSelect;

export type SubjectService = Prisma.ServiceGetPayload<{ select: typeof subjectService }>;

/** The backup key, destinations and schedules, and what they apply to. */
@Injectable()
export class BackupConfigRepository {
  constructor(private readonly prisma: PrismaService) {}

  key(orgId: string): Promise<BackupKey | null> {
    return this.prisma.backupKey.findUnique({ where: { orgId } });
  }

  createKey(data: Prisma.BackupKeyUncheckedCreateInput): Promise<BackupKey> {
    return this.prisma.backupKey.create({ data });
  }

  updateKey(orgId: string, lockedKey: string): Promise<BackupKey> {
    return this.prisma.backupKey.update({ where: { orgId }, data: { lockedKey } });
  }

  destinations(orgId: string): Promise<BackupDestination[]> {
    return this.prisma.backupDestination.findMany({ where: { orgId }, orderBy: { createdAt: 'asc' } });
  }

  destination(orgId: string, id: string): Promise<BackupDestination | null> {
    return this.prisma.backupDestination.findFirst({ where: { id, orgId } });
  }

  createDestination(data: Prisma.BackupDestinationUncheckedCreateInput): Promise<BackupDestination> {
    return this.prisma.backupDestination.create({ data });
  }

  updateDestination(id: string, data: Prisma.BackupDestinationUpdateInput): Promise<BackupDestination> {
    return this.prisma.backupDestination.update({ where: { id }, data });
  }

  async deleteDestination(orgId: string, id: string): Promise<boolean> {
    const result = await this.prisma.backupDestination.deleteMany({ where: { id, orgId } });
    if (result.count === 0) return false;
    const using = await this.prisma.backupPolicy.findMany({ where: { orgId, destinationIds: { has: id } } });
    for (const policy of using) {
      await this.prisma.backupPolicy.update({
        where: { id: policy.id },
        data: { destinationIds: policy.destinationIds.filter((other) => other !== id) },
      });
    }
    return true;
  }

  policies(orgId: string): Promise<BackupPolicy[]> {
    return this.prisma.backupPolicy.findMany({ where: { orgId } });
  }

  policy(orgId: string, subject: string): Promise<BackupPolicy | null> {
    return this.prisma.backupPolicy.findUnique({ where: { orgId_subject: { orgId, subject } } });
  }

  savePolicy(data: Prisma.BackupPolicyUncheckedCreateInput): Promise<BackupPolicy> {
    const { orgId, subject } = data;
    return this.prisma.backupPolicy.upsert({ where: { orgId_subject: { orgId, subject } }, create: data, update: data });
  }

  async deletePolicy(orgId: string, subject: string): Promise<void> {
    await this.prisma.backupPolicy.deleteMany({ where: { orgId, subject } });
  }

  service(orgId: string, id: string): Promise<SubjectService | null> {
    return this.prisma.service.findFirst({ where: { id, orgId }, select: subjectService });
  }

  services(where: Prisma.ServiceWhereInput): Promise<SubjectService[]> {
    return this.prisma.service.findMany({ where, select: subjectService, orderBy: { name: 'asc' } });
  }

  servers(orgId: string) {
    return this.prisma.server.findMany({ where: { orgId }, select: { id: true, name: true, isLocal: true } });
  }

  server(id: string) {
    return this.prisma.server.findUnique({ where: { id }, select: { id: true, orgId: true, isLocal: true } });
  }

  /** The panel's database holds every organization, so only the first one may copy it. */
  async isFirstOrganization(orgId: string): Promise<boolean> {
    const first = await this.prisma.organization.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true } });
    return first?.id === orgId;
  }
}
