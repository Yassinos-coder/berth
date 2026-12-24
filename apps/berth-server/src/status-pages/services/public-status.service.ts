import { Injectable, NotFoundException } from '@nestjs/common';
import type { StatusPage } from '@prisma/client';
import { IncidentRepository } from '../repositories/incident.repository';
import { StatusPageRepository } from '../repositories/status-page.repository';
import { UptimeRepository } from '../repositories/uptime.repository';
import { StatusPageMapper } from '../mappers/status-page.mapper';
import { ServiceHealthUtil } from '../utils/service-health.util';
import { UptimeUtil } from '../utils/uptime.util';
import type { PublicStatusDto } from '../interfaces';

/** One check a minute, so the page shows the last hour. */
const CHECKS_SHOWN = 60;

/** What anyone on the internet may read: no ids of pages or orgs, no internal service names that were renamed. */
@Injectable()
export class PublicStatusService {
  constructor(
    private readonly pages: StatusPageRepository,
    private readonly incidents: IncidentRepository,
    private readonly uptime: UptimeRepository,
  ) {}

  async bySlug(slug: string): Promise<PublicStatusDto> {
    return this.view(await this.pages.findPublishedBySlug(slug));
  }

  async byHost(host: string): Promise<PublicStatusDto> {
    const domain = host.split(':')[0].trim().toLowerCase();
    return this.view(domain ? await this.pages.findPublishedByDomain(domain) : null);
  }

  private async view(page: StatusPage | null): Promise<PublicStatusDto> {
    if (!page) throw new NotFoundException('Status page not found');
    const now = new Date();
    const [services, rows, checks, incidents] = await Promise.all([
      this.pages.services(page.orgId, page.serviceIds),
      this.uptime.history(page.serviceIds, UptimeUtil.firstDay(now)),
      Promise.all(page.serviceIds.map(async (id) => [id, await this.uptime.checks(id, CHECKS_SHOWN)] as const)),
      this.incidents.listPublic(page.id, UptimeUtil.firstDay(now)),
    ]);
    const names = StatusPageMapper.toDto(page).serviceNames;
    const byId = new Map(services.map((service) => [service.id, service]));
    const checksById = new Map(checks);
    const shown = page.serviceIds.flatMap((id) => {
      const service = byId.get(id);
      if (!service) return [];
      return {
        id,
        name: names[id] ?? service.name,
        health: ServiceHealthUtil.of(service.state, service.server.status),
        uptimePercent: UptimeUtil.percent(rows.filter((row) => row.serviceId === id)),
        checks: (checksById.get(id) ?? []).map((check) => ({ at: check.at.toISOString(), health: check.health })),
      };
    });
    const label = new Map(shown.map((service) => [service.id, service.name]));

    return {
      title: page.title,
      description: page.description,
      locales: page.locales,
      overall: ServiceHealthUtil.overall(
        shown.map((service) => service.health),
        incidents.filter((incident) => !incident.resolved).map((incident) => incident.impact),
      ),
      services: shown,
      incidents: incidents.map((incident) => StatusPageMapper.toPublicIncident(incident, label)),
    };
  }
}
