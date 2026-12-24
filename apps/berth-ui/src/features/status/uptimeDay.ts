import type { IncidentImpact, PublicIncident } from '@/interfaces/status';

export type DayLevel = 'none' | 'good' | 'warning' | 'bad';

const IMPACT_LEVEL: Record<IncidentImpact, DayLevel> = {
  maintenance: 'warning',
  minor: 'warning',
  major: 'bad',
  critical: 'bad',
};

const WORST_LAST: DayLevel[] = ['none', 'good', 'warning', 'bad'];

export class UptimeDayUtil {
  /** `day` is a UTC date, `YYYY-MM-DD`, like the server's history. */
  static incidentsOn(day: string, serviceId: string, incidents: PublicIncident[]): PublicIncident[] {
    return incidents.filter((incident) => {
      if (incident.serviceIds && !incident.serviceIds.includes(serviceId)) return false;
      const from = incident.createdAt.slice(0, 10);
      const to = incident.resolvedAt?.slice(0, 10);
      return from <= day && (!to || day <= to);
    });
  }

  static impactLevel(impact: IncidentImpact): DayLevel {
    return IMPACT_LEVEL[impact];
  }

  static level(percent: number | null, incidents: PublicIncident[]): DayLevel {
    const measured: DayLevel = percent === null ? 'none' : percent === 100 ? 'good' : percent >= 99 ? 'warning' : 'bad';
    return incidents
      .map((incident) => this.impactLevel(incident.impact))
      .reduce((worst, level) => (WORST_LAST.indexOf(level) > WORST_LAST.indexOf(worst) ? level : worst), measured);
  }
}
