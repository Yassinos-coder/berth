export type ServiceHealth = 'operational' | 'degraded' | 'outage';
export type OverallHealth = ServiceHealth | 'maintenance';
export type IncidentStatus = 'investigating' | 'identified' | 'monitoring' | 'resolved';
export type IncidentImpact = 'minor' | 'major' | 'critical' | 'maintenance';

export interface IncidentUpdate {
  id: string;
  status: IncidentStatus;
  message: string;
  createdAt: string;
}

interface IncidentBase {
  id: string;
  title: string;
  status: IncidentStatus;
  impact: IncidentImpact;
  createdAt: string;
  resolvedAt: string | null;
  updates: IncidentUpdate[];
}

export interface Incident extends IncidentBase {
  statusPageId: string;
  statusPageTitle: string;
  serviceIds: string[];
}

export interface PublicIncident extends IncidentBase {
  services: string[];
  /** Null when the incident names no service, so it concerns all of them. */
  serviceIds: string[] | null;
}

export interface UptimeCheck {
  at: string;
  health: ServiceHealth;
}

export interface PublicService {
  id: string;
  name: string;
  health: ServiceHealth;
  uptimePercent: number | null;
  checks: UptimeCheck[];
}

export interface PublicStatusData {
  title: string;
  description: string;
  overall: OverallHealth;
  services: PublicService[];
  incidents: PublicIncident[];
}

export interface StatusPage {
  id: string;
  title: string;
  slug: string;
  description: string;
  domain: string | null;
  published: boolean;
  serviceIds: string[];
  serviceNames: Record<string, string>;
}

export type StatusPageInput = Omit<StatusPage, 'id' | 'domain'> & { domain: string };

export interface IncidentInput {
  statusPageId: string;
  title: string;
  message: string;
  status: IncidentStatus;
  impact: IncidentImpact;
  serviceIds: string[];
}
