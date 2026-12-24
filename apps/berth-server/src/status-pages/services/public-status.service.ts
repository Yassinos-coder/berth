import { Injectable, NotFoundException } from '@nestjs/common';
import type { StatusPage } from '@prisma/client';
import { IncidentRepository } from '../repositories/incident.repository';
import { StatusPageRepository } from '../repositories/status-page.repository';
import { UptimeRepository } from '../repositories/uptime.repository';
import { StatusPageMapper } from '../mappers/status-page.mapper';
import { ServiceHealthUtil } from '../utils/service-health.util';
import { UptimeUtil } from '../utils/uptime.util';
import type { PublicStatusDto } from '../interfaces';

const INCIDENT_HISTORY_MS = 30 * 86_400_000;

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
    const [services, rows, incidents] = await Promise.all([
      this.pages.services(page.orgId, page.serviceIds),
      this.uptime.history(page.serviceIds, UptimeUtil.firstDay(now)),
      this.incidents.listPublic(page.id, new Date(now.getTime() - INCIDENT_HISTORY_MS)),
    ]);
    const names = StatusPageMapper.toDto(page).serviceNames;
    const byId = new Map(services.map((service) => [service.id, service]));
    const shown = page.serviceIds.flatMap((id) => {
      const service = byId.get(id);
      if (!service) return [];
      return {
        id,
        name: names[id] ?? service.name,
        health: ServiceHealthUtil.of(service.state, service.server.status),
        uptime: UptimeUtil.history(rows.filter((row) => row.serviceId === id), now),
      };
    });
    const label = new Map(shown.map((service) => [service.id, service.name]));

    return {
      title: page.title,
      description: page.description,
      overall: ServiceHealthUtil.overall(
        shown.map((service) => service.health),
        incidents.filter((incident) => !incident.resolved).map((incident) => incident.impact),
      ),
      services: shown,
      incidents: incidents.map((incident) => StatusPageMapper.toPublicIncident(incident, label)),
    };
  }
}
