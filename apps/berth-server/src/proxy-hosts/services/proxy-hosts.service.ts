import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ProxyHostRepository } from '../repositories/proxy-host.repository';
import { PrismaService } from '../../prisma/prisma.service';
import { RequestHeadersValidator } from '../utils/request-headers.validator';
import { ProxyHostMapper } from '../mappers/proxy-host.mapper';
import { AgentRegistry } from '../../agent-gateway/registry/agent-registry.service';
import { CreateProxyHostDto } from '../dto/create-proxy-host.dto';
import { UpdateProxyHostDto } from '../dto/update-proxy-host.dto';
import type { AuthenticatedUser } from '../../common/interfaces';
import type { ProxyHostDto } from '../interfaces';
import { ConfigApplyService } from '../../config-as-code/services/config-apply.service';

@Injectable()
export class ProxyHostsService {
  constructor(
    private readonly repository: ProxyHostRepository,
    private readonly registry: AgentRegistry,
    private readonly prisma: PrismaService,
    private readonly configApply?: ConfigApplyService,
  ) {}

  async list(orgId: string): Promise<ProxyHostDto[]> {
    const hosts = await this.repository.listByOrg(orgId);
    return hosts.map(ProxyHostMapper.toDto);
  }

  async create(
    user: AuthenticatedUser,
    dto: CreateProxyHostDto,
  ): Promise<ProxyHostDto> {
    const service = await this.repository.serviceForOrg(user.orgId, dto.serviceId);
    if (!service) throw new BadRequestException('Target service not found');

    this.assertRequestHeaders(dto.requestHeaders);
    const domain = dto.domain.trim().toLowerCase();
    await this.assertNotPanelDomain(domain);
    const host = await this.persist(() =>
      this.repository.create({
        orgId: user.orgId,
        serviceId: dto.serviceId,
        domain,
        path: this.normalizePath(dto.path),
        targetPort: dto.targetPort,
        ssl: dto.ssl ?? true,
        forceHttps: dto.forceHttps ?? true,
        requestHeaders: dto.requestHeaders ?? {},
      }),
    );
    await this.registry.reconcileServer(service.serverId);
    await this.configApply?.recordOverrides(user.orgId, dto.serviceId);
    return ProxyHostMapper.toDto(host);
  }

  async update(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateProxyHostDto,
  ): Promise<ProxyHostDto> {
    const existing = await this.repository.findById(user.orgId, id);
    if (!existing) throw new NotFoundException('Proxy host not found');

    this.assertRequestHeaders(dto.requestHeaders);
    const domain = dto.domain?.trim().toLowerCase();
    if (domain) await this.assertNotPanelDomain(domain);

    const movesToService = dto.serviceId && dto.serviceId !== existing.serviceId;
    const target = movesToService
      ? await this.repository.serviceForOrg(user.orgId, dto.serviceId!)
      : null;
    if (movesToService && !target) {
      throw new BadRequestException('Target service not found');
    }

    const updated = await this.persist(() =>
      this.repository.update(user.orgId, id, {
        domain,
        path: dto.path === undefined ? undefined : this.normalizePath(dto.path),
        serviceId: target?.id,
        targetPort: dto.targetPort,
        ssl: dto.ssl,
        forceHttps: dto.ssl === false ? false : dto.forceHttps,
        requestHeaders: dto.requestHeaders,
      }),
    );
    if (!updated) throw new NotFoundException('Proxy host not found');

    const servers = new Set([existing.service.serverId]);
    if (target) servers.add(target.serverId);
    await Promise.all([...servers].map((serverId) => this.registry.reconcileServer(serverId)));
    await this.configApply?.recordOverrides(user.orgId, existing.serviceId);
    if (target) await this.configApply?.recordOverrides(user.orgId, target.id);
    return ProxyHostMapper.toDto(updated);
  }

  async remove(orgId: string, id: string): Promise<void> {
    const existing = await this.repository.findById(orgId, id);
    if (!existing) throw new NotFoundException('Proxy host not found');
    await this.repository.delete(orgId, id);
    await this.registry.reconcileServer(existing.service.serverId);
    // berth.json manages domains too, so a panel edit here can be an override.
    await this.configApply?.recordOverrides(orgId, existing.serviceId);
  }

  private async persist<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new BadRequestException(
          'That domain and path combination is already in use',
        );
      }
      throw error;
    }
  }

  private assertRequestHeaders(headers: unknown): void {
    if (headers === undefined) return;
    const problem = RequestHeadersValidator.problem(headers);
    if (problem) throw new BadRequestException(problem);
  }

  private normalizePath(path?: string): string {
    const trimmed = (path ?? '/').trim();
    if (!trimmed || trimmed === '/') return '/';
    return trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed;
  }

  private async assertNotPanelDomain(domain: string): Promise<void> {
    const organization = await this.prisma.organization.findFirst({
      where: { panelDomain: domain },
      select: { id: true },
    });
    if (organization) {
      throw new BadRequestException(
        'That domain is already assigned to a Berth panel',
      );
    }
    if (await this.prisma.statusPage.findFirst({ where: { domain }, select: { id: true } })) {
      throw new BadRequestException('That domain already serves a status page');
    }
  }
}
