import type { Deployment, ServiceState } from '@/interfaces';

export type ReleaseSignal =
  | { source: 'deployment'; status: Deployment['status'] }
  | { source: 'service'; state: ServiceState };

/**
 * Picks the one status shown for a deployment row. A deployment only records
 * how its release ended; whether the app is healthy now is the service state.
 * For the release that is currently live the service state is the single
 * source of truth, so a crashed container can never sit next to a "Live" row.
 */
export class ReleaseStatus {
  /** The newest deployment that went live is the release the service is running. */
  static currentId(deployments: Deployment[]): string | undefined {
    return deployments.find((deployment) => deployment.status === 'live')?.id;
  }

  static signal(
    deployment: Deployment,
    currentId: string | undefined,
    serviceState: ServiceState | undefined,
  ): ReleaseSignal {
    if (deployment.id !== currentId || !serviceState) {
      return { source: 'deployment', status: deployment.status };
    }
    return { source: 'service', state: serviceState };
  }
}
