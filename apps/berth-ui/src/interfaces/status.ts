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
  /** Languages the page offers; the first is its default. */
  locales: StatusLocale[];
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
  locales: StatusLocale[];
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

export type StatusLocale = 'en' | 'fr' | 'es' | 'ar' | 'zh' | 'hi' | 'pt' | 'ru' | 'bn' | 'de' | 'ja' | 'id';

/** Every word the public status page says by itself. What people write (titles, incidents) is shown as written. */
export interface StatusStrings {
  loading: string;
  missingTitle: string;
  missingBody: string;
  unavailableTitle: string;
  unavailableBody: string;
  language: string;
  updated: (time: string) => string;
  services: string;
  noServices: string;
  happeningNow: string;
  pastIncidents: string;
  noRecent: string;
  affects: (services: string) => string;
  overall: Record<OverallHealth, string>;
  health: Record<ServiceHealth, string>;
  incidentStatus: Record<IncidentStatus, string>;
  impact: Record<IncidentImpact, string>;
  /** What a check says when no incident was reported at that moment. */
  quiet: Record<ServiceHealth, string>;
  notChecked: string;
  noChecks: string;
  noHistory: string;
  now: string;
  uptime: (percent: string) => string;
  barsLabel: (name: string, checks: number, summary: string) => string;
}
