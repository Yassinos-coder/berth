import { Badge } from '@/components/ui/badge';
import { StatusDot, type Tone } from '@/components/shared/StatusDot';
import type {
  AgentStatus,
  DeploymentStatus,
  ServiceState,
} from '@/interfaces';

type BadgeVariant = 'default' | 'secondary' | 'success' | 'warning' | 'destructive' | 'outline';

interface Descriptor {
  label: string;
  variant: BadgeVariant;
  tone: Tone;
  pulse?: boolean;
}

const SERVICE_STATE: Record<ServiceState, Descriptor> = {
  running: { label: 'Running', variant: 'success', tone: 'success' },
  building: { label: 'Building', variant: 'warning', tone: 'warning', pulse: true },
  starting: { label: 'Starting', variant: 'warning', tone: 'warning', pulse: true },
  unhealthy: { label: 'Unhealthy', variant: 'warning', tone: 'warning' },
  stopped: { label: 'Stopped', variant: 'secondary', tone: 'muted' },
  crashed: { label: 'Crashed', variant: 'destructive', tone: 'destructive' },
};

const AGENT_STATUS: Record<AgentStatus, Descriptor> = {
  online: { label: 'Online', variant: 'success', tone: 'success' },
  offline: { label: 'Offline', variant: 'secondary', tone: 'muted' },
  enrolling: { label: 'Enrolling', variant: 'warning', tone: 'warning', pulse: true },
  degraded: { label: 'Degraded', variant: 'warning', tone: 'warning' },
};

const DEPLOYMENT_STATUS: Record<DeploymentStatus, Descriptor> = {
  queued: { label: 'Queued', variant: 'secondary', tone: 'muted' },
  building: { label: 'Building', variant: 'warning', tone: 'warning', pulse: true },
  deploying: { label: 'Deploying', variant: 'warning', tone: 'warning', pulse: true },
  live: { label: 'Live', variant: 'success', tone: 'success' },
  failed: { label: 'Failed', variant: 'destructive', tone: 'destructive' },
  canceled: { label: 'Canceled', variant: 'secondary', tone: 'muted' },
};

const REPLACED: Descriptor = { label: 'Replaced', variant: 'outline', tone: 'muted' };

function render({ label, variant, tone, pulse }: Descriptor) {
  return (
    <Badge variant={variant} className="gap-1.5 py-1">
      <StatusDot tone={tone} pulse={pulse} />
      {label}
    </Badge>
  );
}

/**
 * The container's state, plus the deploy in progress when there is one. Every
 * view uses this, so the overview, the list and the service page always agree.
 */
export function ServiceStateBadge({
  state,
  activeDeployment,
}: {
  state: ServiceState;
  activeDeployment?: DeploymentStatus;
}) {
  if (!activeDeployment) return render(SERVICE_STATE[state]);
  return (
    <span className="inline-flex items-center gap-1.5">
      {render(SERVICE_STATE[state])}
      {render(DEPLOYMENT_STATUS[activeDeployment])}
    </span>
  );
}

export function AgentStatusBadge({ status }: { status: AgentStatus }) {
  return render(AGENT_STATUS[status]);
}

export function DeploymentStatusBadge({ status }: { status: DeploymentStatus }) {
  return render(DEPLOYMENT_STATUS[status]);
}

/** An older release that went live and has since been replaced by a newer one. */
export function ReplacedDeploymentBadge() {
  return render(REPLACED);
}
