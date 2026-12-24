import type { IncidentImpact, IncidentStatus } from '@prisma/client';

export type ServiceHealth = 'operational' | 'degraded' | 'outage';
export type OverallHealth = ServiceHealth | 'maintenance';

export interface UptimeRow {
  day: Date;
  upMinutes: number;
  downMinutes: number;
}

export interface UptimeSample {
  serviceId: string;
  health: ServiceHealth;
}

export interface UptimeCheckDto {
  at: string;
  health: ServiceHealth;
}

export interface IncidentUpdateDto {
  id: string;
  status: IncidentStatus;
  message: string;
  createdAt: string;
}

export interface IncidentDto {
  id: string;
  statusPageId: string;
  statusPageTitle: string;
  title: string;
  status: IncidentStatus;
  impact: IncidentImpact;
  serviceIds: string[];
  createdAt: string;
  resolvedAt: string | null;
  updates: IncidentUpdateDto[];
}

export interface StatusPageDto {
  id: string;
  title: string;
  slug: string;
  description: string;
  domain: string | null;
  published: boolean;
  serviceIds: string[];
  serviceNames: Record<string, string>;
  locales: string[];
}

export interface PublicServiceDto {
  id: string;
  name: string;
  health: ServiceHealth;
  /** Over the last 90 days; null before anything was measured. */
  uptimePercent: number | null;
  /** The latest checks, oldest first. */
  checks: UptimeCheckDto[];
}

export interface PublicIncidentDto {
  id: string;
  title: string;
  status: IncidentStatus;
  impact: IncidentImpact;
  services: string[];
  /** Null when the incident names no service, so it concerns all of them. */
  serviceIds: string[] | null;
  createdAt: string;
  resolvedAt: string | null;
  updates: IncidentUpdateDto[];
}

export interface PublicStatusDto {
  title: string;
  description: string;
  locales: string[];
  overall: OverallHealth;
  services: PublicServiceDto[];
  incidents: PublicIncidentDto[];
}
