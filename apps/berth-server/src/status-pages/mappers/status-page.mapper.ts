import type { StatusPage } from '@prisma/client';
import type { IncidentRecord } from '../repositories/incident.repository';
import type { IncidentDto, PublicIncidentDto, StatusPageDto } from '../interfaces';

export class StatusPageMapper {
  static toDto(page: StatusPage): StatusPageDto {
    return {
      id: page.id,
      title: page.title,
      slug: page.slug,
      description: page.description,
      domain: page.domain,
      published: page.published,
      serviceIds: page.serviceIds,
      serviceNames: (page.serviceNames ?? {}) as Record<string, string>,
      locales: page.locales,
    };
  }

  static toIncident(incident: IncidentRecord): IncidentDto {
    return {
      id: incident.id,
      statusPageId: incident.statusPageId,
      statusPageTitle: incident.statusPage.title,
      title: incident.title,
      status: incident.status,
      impact: incident.impact,
      serviceIds: incident.serviceIds,
      createdAt: incident.createdAt.toISOString(),
      resolvedAt: incident.resolvedAt?.toISOString() ?? null,
      updates: incident.updates.map((update) => ({
        id: update.id,
        status: update.status,
        message: update.message,
        createdAt: update.createdAt.toISOString(),
      })),
    };
  }

  /** `names` holds the public name of each service still on the page. */
  static toPublicIncident(incident: IncidentRecord, names: Map<string, string>): PublicIncidentDto {
    const { id, title, status, impact, createdAt, resolvedAt, updates, serviceIds } = this.toIncident(incident);
    const services = serviceIds.flatMap((serviceId) => names.get(serviceId) ?? []);
    const shown = serviceIds.length ? serviceIds.filter((serviceId) => names.has(serviceId)) : null;
    return { id, title, status, impact, services, serviceIds: shown, createdAt, resolvedAt, updates };
  }
}
