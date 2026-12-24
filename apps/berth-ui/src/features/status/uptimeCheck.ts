import type { IncidentImpact, PublicIncident, ServiceHealth } from '@/interfaces/status';

export type CheckLevel = 'none' | 'good' | 'warning' | 'bad';

const IMPACT_LEVEL: Record<IncidentImpact, CheckLevel> = {
  maintenance: 'warning',
  minor: 'warning',
  major: 'bad',
  critical: 'bad',
};

const HEALTH_LEVEL: Record<ServiceHealth, CheckLevel> = { operational: 'good', degraded: 'warning', outage: 'bad' };

const WORST_LAST: CheckLevel[] = ['none', 'good', 'warning', 'bad'];

export class UptimeCheckUtil {
  static incidentsAt(at: string, serviceId: string, incidents: PublicIncident[]): PublicIncident[] {
    const time = Date.parse(at);
    return incidents.filter((incident) => {
      if (incident.serviceIds && !incident.serviceIds.includes(serviceId)) return false;
      return Date.parse(incident.createdAt) <= time && (!incident.resolvedAt || time <= Date.parse(incident.resolvedAt));
    });
  }

  static impactLevel(impact: IncidentImpact): CheckLevel {
    return IMPACT_LEVEL[impact];
  }

  /** The worse of what the check measured and what was reported at that moment. */
  static level(health: ServiceHealth | undefined, incidents: PublicIncident[]): CheckLevel {
    return incidents
      .map((incident) => this.impactLevel(incident.impact))
      .reduce((worst, level) => (WORST_LAST.indexOf(level) > WORST_LAST.indexOf(worst) ? level : worst), health ? HEALTH_LEVEL[health] : 'none');
  }
}
