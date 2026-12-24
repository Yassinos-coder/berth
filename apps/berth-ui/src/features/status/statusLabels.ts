import { CircleAlert, CircleCheck, CircleX, Wrench, type LucideIcon } from 'lucide-react';
import type { IncidentImpact, IncidentStatus, OverallHealth, ServiceHealth } from '@/interfaces/status';

export const INCIDENT_STATUS: Record<IncidentStatus, string> = {
  investigating: 'Investigating',
  identified: 'Identified',
  monitoring: 'Monitoring',
  resolved: 'Resolved',
};

export const INCIDENT_IMPACT: Record<IncidentImpact, { label: string; tone: string }> = {
  minor: { label: 'Minor', tone: 'bg-warning/15 text-warning' },
  major: { label: 'Major', tone: 'bg-warning/15 text-warning' },
  critical: { label: 'Critical', tone: 'bg-destructive/15 text-destructive' },
  maintenance: { label: 'Maintenance', tone: 'bg-secondary text-secondary-foreground' },
};

export const SERVICE_HEALTH: Record<ServiceHealth, { label: string; tone: string }> = {
  operational: { label: 'Operational', tone: 'text-success' },
  degraded: { label: 'Degraded', tone: 'text-warning' },
  outage: { label: 'Outage', tone: 'text-destructive' },
};

export const OVERALL_HEALTH: Record<OverallHealth, { label: string; tone: string; icon: LucideIcon }> = {
  operational: { label: 'All systems operational', tone: 'bg-success/12 text-success', icon: CircleCheck },
  degraded: { label: 'Some systems are having problems', tone: 'bg-warning/12 text-warning', icon: CircleAlert },
  outage: { label: 'Major outage', tone: 'bg-destructive/12 text-destructive', icon: CircleX },
  maintenance: { label: 'Maintenance in progress', tone: 'bg-secondary text-secondary-foreground', icon: Wrench },
};
