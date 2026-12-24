import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { ConfigDomain, ConfigStackWithServices } from '../interfaces';

const withServices = {
  services: {
    select: { id: true, name: true, configKey: true, configOverrides: true },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.ConfigStackInclude;

const serviceState = {
  envVars: true,
  proxyHosts: { select: { id: true, domain: true, path: true }, orderBy: { createdAt: 'asc' } },
  configStack: true,
} satisfies Prisma.ServiceInclude;

export type ServiceWithConfigState = Prisma.ServiceGetPayload<{ include: typeof serviceState }>;

@Injectable()
export class ConfigStackRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(orgId: string, id: string): Promise<ConfigStackWithServices | null> {
    return this.prisma.configStack.findFirst({ where: { id, orgId }, include: withServices });
  }

  findByRepoBranch(orgId: string, repo: string, branch: string): Promise<ConfigStackWithServices[]> {
    return this.prisma.configStack.findMany({ where: { orgId, repo, branch }, include: withServices });
  }

  findService(orgId: string, serviceId: string): Promise<ServiceWithConfigState | null> {
    return this.prisma.service.findFirst({ where: { id: serviceId, orgId }, include: serviceState });
  }

  async existingNames(serverId: string, names: string[]): Promise<string[]> {
    const rows = await this.prisma.service.findMany({
      where: { serverId, name: { in: names } },
      select: { name: true },
    });
    return rows.map((row) => row.name);
  }

  async environmentExists(orgId: string, id: string): Promise<boolean> {
    return (await this.prisma.environment.count({ where: { id, orgId } })) > 0;
  }

  async isPanelDomain(domain: string): Promise<boolean> {
    const [panels, statusPages] = await Promise.all([
      this.prisma.organization.count({ where: { panelDomain: domain } }),
      this.prisma.statusPage.count({ where: { domain } }),
    ]);
    return panels + statusPages > 0;
  }

  /** Domain+path pairs already routed to a different service. */
  async domainsTakenElsewhere(serviceId: string, hosts: ConfigDomain[]): Promise<ConfigDomain[]> {
    if (hosts.length === 0) return [];
    const rows = await this.prisma.proxyHost.findMany({
      where: { serviceId: { not: serviceId }, OR: hosts.map((host) => ({ domain: host.domain, path: host.path })) },
      select: { domain: true, path: true },
    });
    return rows;
  }

  create(data: {
    orgId: string;
    serverId: string;
    environmentId?: string | null;
    repo?: string | null;
    branch?: string | null;
    path: string;
    mode: string;
    lastSha?: string | null;
  }) {
    return this.prisma.configStack.create({ data: { ...data, lastAppliedAt: new Date() } });
  }

  async markSynced(id: string, sha: string | null, error: string | null): Promise<void> {
    await this.prisma.configStack.update({
      where: { id },
      data: { lastSha: sha ?? undefined, lastError: error, lastAppliedAt: error ? undefined : new Date() },
    });
  }

  async markFailed(id: string, error: string): Promise<void> {
    await this.prisma.configStack.update({ where: { id }, data: { lastError: error } });
  }

  async linkService(
    orgId: string,
    serviceId: string,
    link: { configStackId: string; configKey: string | null; configSnapshot: Prisma.InputJsonValue },
  ): Promise<void> {
    await this.prisma.service.updateMany({
      where: { id: serviceId, orgId },
      data: { ...link, configOverrides: [] },
    });
  }

  async setSnapshot(serviceId: string, snapshot: Prisma.InputJsonValue): Promise<void> {
    await this.prisma.service.update({ where: { id: serviceId }, data: { configSnapshot: snapshot } });
  }

  async setOverrides(serviceId: string, overrides: string[]): Promise<void> {
    await this.prisma.service.update({ where: { id: serviceId }, data: { configOverrides: overrides } });
  }

  /** The file stopped declaring this service: it stays linked but nothing manages it. */
  async forgetSnapshot(serviceId: string): Promise<void> {
    await this.prisma.service.update({
      where: { id: serviceId },
      data: { configSnapshot: Prisma.DbNull, configOverrides: [] },
    });
  }

  async serverExists(orgId: string, serverId: string): Promise<boolean> {
    return (await this.prisma.server.count({ where: { id: serverId, orgId } })) > 0;
  }

  async unlinkService(orgId: string, serviceId: string): Promise<void> {
    await this.prisma.service.updateMany({
      where: { id: serviceId, orgId },
      data: { configStackId: null, configKey: null, configSnapshot: Prisma.DbNull, configOverrides: [] },
    });
  }

  /** Removes a stack once no service follows it any more. */
  async deleteIfEmpty(id: string): Promise<void> {
    await this.prisma.configStack.deleteMany({ where: { id, services: { none: {} } } });
  }

  async delete(orgId: string, id: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.service.updateMany({
        where: { configStackId: id, orgId },
        data: { configStackId: null, configKey: null, configSnapshot: Prisma.DbNull, configOverrides: [] },
      }),
      this.prisma.configStack.deleteMany({ where: { id, orgId } }),
    ]);
  }

  /** Writes plain variables from the file; secrets are never written from a file. */
  async upsertPlainEnv(serviceId: string, env: { key: string; value: string }[]): Promise<void> {
    if (env.length === 0) return;
    await this.prisma.$transaction(
      env.map((item) =>
        this.prisma.envVar.upsert({
          where: { serviceId_key: { serviceId, key: item.key } },
          create: { serviceId, key: item.key, value: item.value, isSecret: false },
          update: { value: item.value, isSecret: false },
        }),
      ),
    );
  }

  async deleteEnv(serviceId: string, keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    await this.prisma.envVar.deleteMany({ where: { serviceId, key: { in: keys } } });
  }

  async createProxyHosts(orgId: string, serviceId: string, targetPort: number, hosts: ConfigDomain[]): Promise<void> {
    if (hosts.length === 0) return;
    await this.prisma.proxyHost.createMany({
      data: hosts.map((host) => ({
        orgId,
        serviceId,
        domain: host.domain,
        path: host.path,
        targetPort,
        ssl: true,
        forceHttps: true,
      })),
      skipDuplicates: true,
    });
  }

  async deleteProxyHosts(serviceId: string, hosts: ConfigDomain[]): Promise<void> {
    if (hosts.length === 0) return;
    await this.prisma.proxyHost.deleteMany({
      where: { serviceId, OR: hosts.map((host) => ({ domain: host.domain, path: host.path })) },
    });
  }

  async recordFailedDeployment(data: {
    orgId: string;
    serviceId: string;
    trigger: 'push' | 'redeploy' | 'manual';
    branch?: string;
    commitSha?: string;
    commitMessage?: string;
    author?: string;
    configPath: string;
    configError: string;
  }): Promise<void> {
    await this.prisma.deployment.create({ data: { ...data, status: 'failed' } });
  }
}
