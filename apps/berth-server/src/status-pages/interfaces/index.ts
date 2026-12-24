import type { IncidentImpact, IncidentStatus } from '@prisma/client';

export type ServiceHealth = 'operational' | 'degraded' | 'outage';
export type OverallHealth = ServiceHealth | 'maintenance';

export interface UptimeDay {
  day: string;
  /** Null when nothing was measured that day. */
  percent: number | null;
}

export interface UptimeHistory {
  percent: number | null;
  days: UptimeDay[];
}

export interface UptimeRow {
  day: Date;
  upMinutes: number;
  downMinutes: number;
}

export interface UptimeSample {
  serviceId: string;
  up: boolean;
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
}

export interface PublicServiceDto {
  id: string;
  name: string;
  health: ServiceHealth;
  uptime: UptimeHistory;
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
  overall: OverallHealth;
  services: PublicServiceDto[];
  incidents: PublicIncidentDto[];
}
