import type { DeploymentStatus, DeploymentTrigger } from '@prisma/client';

export interface DeploymentDto {
  id: string;
  serviceId: string;
  serviceName: string;
  status: DeploymentStatus;
  trigger: DeploymentTrigger;
  branch?: string;
  commitSha?: string;
  commitMessage?: string;
  author?: string;
  durationSeconds?: number;
  /** The berth.json this deploy read, if any. */
  configPath?: string;
  /** Why the deploy was rejected before building: the berth.json problem. */
  configError?: string;
  createdAt: string;
}
