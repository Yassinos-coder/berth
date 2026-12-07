import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { PrismaService } from '../../prisma/prisma.service';
import { AgentRegistry } from '../../agent-gateway/registry/agent-registry.service';
import type { SystemVersionDto } from '../interfaces';

const BRANCH = 'production';
const COMMITS_URL =
  'https://api.github.com/repos/Yassinos-coder/berth/commits/production';
const CACHE_MS = 10 * 60 * 1000;

@Injectable()
export class SystemService {
  private readonly logger = new Logger(SystemService.name);
  private readonly version = this.readVersion();
  private cache?: { sha: string; at: number };

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: AgentRegistry,
  ) {}

  async getVersion(): Promise<SystemVersionDto> {
    const commit = process.env.BERTH_COMMIT ?? '';
    const latestCommit = await this.latestProductionSha();
    const updateAvailable = Boolean(
      commit && latestCommit && !latestCommit.startsWith(commit),
    );
    return { version: this.version, commit, latestCommit, updateAvailable, branch: BRANCH };
  }

  async getResourceSettings(orgId: string): Promise<{ enabled: boolean }> {
    const organization = await this.prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      select: { smartResourcesEnabled: true },
    });
    return { enabled: organization.smartResourcesEnabled };
  }

  async updateResourceSettings(
    orgId: string,
    enabled: boolean,
  ): Promise<{ enabled: boolean }> {
    const organization = await this.prisma.organization.update({
      where: { id: orgId },
      data: { smartResourcesEnabled: enabled },
      select: { smartResourcesEnabled: true },
    });
    await this.prisma.activity.create({
      data: {
        orgId,
        kind: 'system',
        title: `Smart resources ${enabled ? 'enabled' : 'disabled'}`,
        detail: enabled
          ? 'Memory limits will grow after sustained pressure.'
          : 'Automatic memory limit changes are paused.',
        actor: 'system',
      },
    });
    return { enabled: organization.smartResourcesEnabled };
  }

  async getPanelDomain(orgId: string): Promise<{ domain: string }> {
    const organization = await this.prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      select: { panelDomain: true },
    });
    return { domain: organization.panelDomain ?? '' };
  }

  async updatePanelDomain(
    orgId: string,
    input: string,
  ): Promise<{ domain: string }> {
    const domain = input.trim().toLowerCase();
    const panelHost = await this.resolvePanelHost(orgId);
    if (!panelHost) {
      throw new NotFoundException('Could not identify the panel host');
    }
    if (domain) {
      const proxyHost = await this.prisma.proxyHost.findFirst({
        where: { domain },
        select: { id: true },
      });
      if (proxyHost) {
        throw new BadRequestException(
          'That domain is already assigned to an application proxy host',
        );
      }
    }

    let organization: { panelDomain: string | null };
    try {
      organization = await this.prisma.organization.update({
        where: { id: orgId, OR: [{ panelHttpEnabled: true }, { panelDomain: domain || null }] },
        data: { panelDomain: domain || null },
        select: { panelDomain: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new BadRequestException('Enable panel HTTP access before changing the HTTPS domain');
      }
      if (
        error instanceof Prisma.PrismaClientKnownRequestError
        && error.code === 'P2002'
      ) {
        throw new BadRequestException('That panel domain is already in use');
      }
      throw error;
    }

    await this.registry.reconcileServer(panelHost.id);
    await this.prisma.activity.create({
      data: {
        orgId,
        kind: 'system',
        title: domain ? 'Panel domain configured' : 'Panel domain removed',
        detail: domain
          ? `HTTPS will be provisioned automatically for ${domain}.`
          : 'The dedicated panel HTTPS route was disabled.',
        actor: 'system',
      },
    });
    return { domain: organization.panelDomain ?? '' };
  }

  async triggerUpdate(orgId: string): Promise<{ started: boolean }> {
    const server = await this.resolvePanelHost(orgId);
    if (!server) {
      throw new NotFoundException(
        'Could not identify the panel host — run `sudo berth-update` on the server',
      );
    }
    const sent = this.registry.send(server.id, { type: 'SelfUpdate' });
    if (!sent) {
      throw new ConflictException(
        'The agent is offline — run `sudo berth-update` on the host instead',
      );
    }
    return { started: true };
  }

  private async resolvePanelHost(orgId: string) {
    const local = await this.prisma.server.findFirst({
      where: { orgId, isLocal: true },
    });
    if (local) return local;

    // Single-box self-hosted: the only server is the panel host.
    const servers = await this.prisma.server.findMany({
      where: { orgId },
      take: 2,
    });
    return servers.length === 1 ? servers[0] : null;
  }

  private async latestProductionSha(): Promise<string | null> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) {
      return this.cache.sha;
    }
    try {
      const res = await fetch(COMMITS_URL, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'berth-panel',
        },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return this.cache?.sha ?? null;
      const data = (await res.json()) as { sha?: string };
      if (!data.sha) return this.cache?.sha ?? null;
      this.cache = { sha: data.sha, at: Date.now() };
      return data.sha;
    } catch {
      return this.cache?.sha ?? null;
    }
  }

  // Releases bump the workspace root package.json; the app's own package.json is not kept in step, so walk up from
  // the working directory to the root (the one that declares workspaces) instead of reading the nearest file.
  private readVersion(): string {
    let directory = process.cwd();
    for (;;) {
      const pkg = this.readPackage(resolve(directory, 'package.json'));
      if (pkg?.workspaces) return pkg.version ?? '0.0.0';
      const parent = dirname(directory);
      if (parent === directory) return this.readPackage(resolve(process.cwd(), 'package.json'))?.version ?? '0.0.0';
      directory = parent;
    }
  }

  private readPackage(path: string): { version?: string; workspaces?: unknown } | null {
    try {
      return JSON.parse(readFileSync(path, 'utf8')) as { version?: string; workspaces?: unknown };
    } catch {
      return null;
    }
  }
}
