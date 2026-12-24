import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type StatusPage } from '@prisma/client';
import { AgentRegistry } from '../../agent-gateway/registry/agent-registry.service';
import { DnsCheckService } from '../../proxy-hosts/services/dns-check.service';
import type { DnsCheckDto } from '../../proxy-hosts/interfaces/dns-check';
import { CreateStatusPageDto } from '../dto/create-status-page.dto';
import { UpdateStatusPageDto } from '../dto/update-status-page.dto';
import { StatusPageRepository } from '../repositories/status-page.repository';
import { StatusPageMapper } from '../mappers/status-page.mapper';
import { StatusPageValidator } from '../validators/status-page.validator';
import type { StatusPageDto } from '../interfaces';

@Injectable()
export class StatusPagesService {
  constructor(
    private readonly pages: StatusPageRepository,
    private readonly registry: AgentRegistry,
    private readonly dns: DnsCheckService,
  ) {}

  async list(orgId: string): Promise<StatusPageDto[]> {
    return (await this.pages.list(orgId)).map((page) => StatusPageMapper.toDto(page));
  }

  async dnsCheck(orgId: string, domain: string): Promise<DnsCheckDto> {
    const name = StatusPageValidator.domain(domain);
    if (!name) throw new BadRequestException('Enter a domain to check');
    const server = await this.pages.localServer(orgId);
    return this.dns.checkAddress(name, server?.ip);
  }

  async create(orgId: string, dto: CreateStatusPageDto): Promise<StatusPageDto> {
    await this.assertServices(orgId, dto.serviceIds);
    const domain = StatusPageValidator.domain(dto.domain);
    if (domain) await this.assertDomainFree(orgId, domain);
    const page = await this.persist(() =>
      this.pages.create({
        orgId,
        title: dto.title.trim(),
        slug: StatusPageValidator.slug(dto.slug),
        description: dto.description?.trim() ?? '',
        domain,
        published: dto.published ?? true,
        locales: dto.locales ?? ['en'],
        serviceIds: dto.serviceIds,
        serviceNames: StatusPageValidator.serviceNames(dto.serviceNames ?? {}, dto.serviceIds),
      }),
    );
    if (domain) await this.reconcileEdge(orgId);
    return StatusPageMapper.toDto(page);
  }

  async update(orgId: string, id: string, dto: UpdateStatusPageDto): Promise<StatusPageDto> {
    const existing = await this.requirePage(orgId, id);
    const serviceIds = dto.serviceIds ?? existing.serviceIds;
    if (dto.serviceIds) await this.assertServices(orgId, dto.serviceIds);
    const domain = dto.domain === undefined ? existing.domain : StatusPageValidator.domain(dto.domain);
    if (domain && domain !== existing.domain) await this.assertDomainFree(orgId, domain);
    const names = dto.serviceNames ?? StatusPageMapper.toDto(existing).serviceNames;

    const page = await this.persist(() =>
      this.pages.update(id, {
        title: dto.title?.trim(),
        slug: dto.slug === undefined ? undefined : StatusPageValidator.slug(dto.slug),
        description: dto.description?.trim(),
        domain,
        published: dto.published,
        locales: dto.locales,
        serviceIds,
        serviceNames: StatusPageValidator.serviceNames(names, serviceIds),
      }),
    );
    if (page.domain !== existing.domain || (page.domain && page.published !== existing.published)) {
      await this.reconcileEdge(orgId);
    }
    return StatusPageMapper.toDto(page);
  }

  async remove(orgId: string, id: string): Promise<void> {
    const existing = await this.requirePage(orgId, id);
    await this.pages.delete(orgId, id);
    if (existing.domain) await this.reconcileEdge(orgId);
  }

  private async requirePage(orgId: string, id: string): Promise<StatusPage> {
    const page = await this.pages.findById(orgId, id);
    if (!page) throw new NotFoundException('Status page not found');
    return page;
  }

  private async assertServices(orgId: string, ids: string[]): Promise<void> {
    if ((await this.pages.countServices(orgId, ids)) !== ids.length) {
      throw new NotFoundException('One or more services were not found');
    }
  }

  private async assertDomainFree(orgId: string, domain: string): Promise<void> {
    if (!(await this.pages.localServer(orgId))) {
      throw new BadRequestException('A custom domain needs the panel server’s own agent');
    }
    if (await this.pages.domainInUse(domain)) {
      throw new BadRequestException('That domain already serves the panel or an application');
    }
  }

  private async reconcileEdge(orgId: string): Promise<void> {
    const server = await this.pages.localServer(orgId);
    if (server) await this.registry.reconcileServer(server.id);
  }

  private async persist<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const taken = String(error.meta?.target ?? '').includes('domain') ? 'domain' : 'address';
        throw new BadRequestException(`That ${taken} is already used by another status page`);
      }
      throw error;
    }
  }
}
