import type { AgentStatus, IncidentImpact, ServiceState } from '@prisma/client';
import type { OverallHealth, ServiceHealth } from '../interfaces';

export class ServiceHealthUtil {
  /** A redeploy keeps the old container serving, so building and starting are not downtime. */
  static of(state: ServiceState, server: AgentStatus): ServiceHealth {
    if (server === 'offline') return 'outage';
    if (state === 'crashed' || state === 'stopped') return 'outage';
    if (state === 'unhealthy') return 'degraded';
    return 'operational';
  }

  static overall(services: ServiceHealth[], openImpacts: IncidentImpact[]): OverallHealth {
    const allDown = services.length > 0 && services.every((health) => health === 'outage');
    if (allDown || openImpacts.includes('critical')) return 'outage';
    const troubled = services.some((health) => health !== 'operational');
    if (troubled || openImpacts.some((impact) => impact !== 'maintenance')) return 'degraded';
    if (openImpacts.includes('maintenance')) return 'maintenance';
    return 'operational';
  }
}
