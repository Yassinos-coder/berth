import type { Deployment, ServiceState } from '@/interfaces';

export type ReleaseSignal =
  | { source: 'deployment'; status: Deployment['status'] }
  | { source: 'service'; state: ServiceState }
  | { source: 'replaced' };

/**
 * Picks the one status shown for a deployment row. A deployment only records
 * how its release ended; whether the app is healthy now is the service state.
 * For the release that is currently live the service state is the single
 * source of truth, so a crashed container can never sit next to a "Live" row.
 * An older release that went live has since been replaced by a newer one, so
 * it is shown as replaced rather than as a second "Live".
 */
export class ReleaseStatus {
  /**
   * The newest deployment that went live, per service, is the release that
   * service is running. Expects the list newest first, as the API returns it.
   */
  static currentIds(deployments: Deployment[]): Set<string> {
    const seen = new Set<string>();
    const current = new Set<string>();
    for (const deployment of deployments) {
      if (deployment.status !== 'live' || seen.has(deployment.serviceId)) continue;
      seen.add(deployment.serviceId);
      current.add(deployment.id);
    }
    return current;
  }

  static signal(
    deployment: Deployment,
    currentIds: Set<string>,
    serviceState: ServiceState | undefined,
  ): ReleaseSignal {
    const isCurrent = currentIds.has(deployment.id);
    if (deployment.status === 'live' && !isCurrent) return { source: 'replaced' };
    if (!isCurrent || !serviceState) return { source: 'deployment', status: deployment.status };
    return { source: 'service', state: serviceState };
  }

  /** What a row shows when no commit was recorded for it. */
  static untrackedLabel(trigger: Deployment['trigger']): string {
    if (trigger === 'manual') return 'First deploy';
    if (trigger === 'redeploy') return 'Redeploy of the last build';
    return 'No commit recorded';
  }
}
