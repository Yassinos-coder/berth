import { GitCommitHorizontal, RotateCcw } from 'lucide-react';
import { GithubIcon } from '@/components/shared/GithubIcon';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DeploymentStatusBadge,
  ReplacedDeploymentBadge,
  ServiceStateBadge,
} from '@/components/shared/StatusBadge';
import { ReleaseStatus, type ReleaseSignal } from '@/features/deployments/utils/releaseStatus';
import { Format } from '@/lib/format';
import type { Deployment, ServiceState } from '@/interfaces';

interface DeploymentsTableProps {
  deployments: Deployment[];
  showService?: boolean;
  onRollback?: (id: string) => void;
  onViewBuildLogs?: () => void;
  rollbackPendingId?: string;
  /** Live state of the service, when the table belongs to a single service. */
  serviceState?: ServiceState;
}

function ReleaseBadge({ signal }: { signal: ReleaseSignal }) {
  if (signal.source === 'replaced') return <ReplacedDeploymentBadge />;
  if (signal.source === 'service') return <ServiceStateBadge state={signal.state} />;
  return <DeploymentStatusBadge status={signal.status} />;
}

const TRIGGER_LABEL: Record<string, string> = {
  push: 'GitHub push',
  manual: 'Manual',
  redeploy: 'Redeploy',
  rollback: 'Rollback',
};

export function DeploymentsTable({
  deployments,
  showService = false,
  onRollback,
  onViewBuildLogs,
  rollbackPendingId,
  serviceState,
}: DeploymentsTableProps) {
  const currentIds = ReleaseStatus.currentIds(deployments);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Commit</TableHead>
          {showService ? <TableHead>Service</TableHead> : null}
          <TableHead>Status</TableHead>
          <TableHead>Trigger</TableHead>
          <TableHead>Duration</TableHead>
          <TableHead>When</TableHead>
          {onRollback || onViewBuildLogs ? <TableHead className="text-right">Actions</TableHead> : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {deployments.map((dep) => {
          const signal = ReleaseStatus.signal(dep, currentIds, serviceState);
          const isReplaced = signal.source === 'replaced';
          const isCurrent = currentIds.has(dep.id);
          return (
          <TableRow
            key={dep.id}
            data-replaced={isReplaced || undefined}
            className={isReplaced ? 'text-muted-foreground opacity-60' : undefined}
          >
            <TableCell>
              <div className="flex items-center gap-2">
                <GitCommitHorizontal className="text-muted-foreground size-4" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="max-w-[240px] truncate text-sm font-medium">
                    {dep.commitMessage ?? ReleaseStatus.untrackedLabel(dep.trigger)}
                  </p>
                  <p className="text-muted-foreground font-mono text-xs">
                    {dep.commitSha ? Format.commit(dep.commitSha) : '—'}
                    {dep.branch ? ` · ${dep.branch}` : ''}
                  </p>
                  {dep.configError ? (
                    <p className="text-destructive max-w-[320px] text-xs" title={dep.configError}>
                      {dep.configPath ?? 'berth.json'}: {dep.configError}
                    </p>
                  ) : null}
                </div>
              </div>
            </TableCell>
            {showService ? (
              <TableCell className="text-sm">{dep.serviceName}</TableCell>
            ) : null}
            <TableCell>
              <ReleaseBadge signal={signal} />
            </TableCell>
            <TableCell>
              <Badge variant="outline" className="gap-1">
                {dep.trigger === 'push' ? <GithubIcon className="size-3" aria-hidden="true" /> : null}
                {TRIGGER_LABEL[dep.trigger] ?? dep.trigger}
              </Badge>
            </TableCell>
            <TableCell className="text-muted-foreground text-sm tabular-nums">
              {dep.durationSeconds ? Format.duration(dep.durationSeconds) : '—'}
            </TableCell>
            <TableCell className="text-muted-foreground text-sm">
              {Format.relativeTime(dep.createdAt)}
            </TableCell>
            {onRollback || onViewBuildLogs ? (
              <TableCell className="text-right">
                {onViewBuildLogs ? (
                  <Button variant="ghost" size="sm" onClick={onViewBuildLogs}>
                    Build logs
                  </Button>
                ) : null}
                {onRollback ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={dep.status !== 'live' || !dep.commitSha || isCurrent || rollbackPendingId === dep.id}
                  onClick={() => onRollback(dep.id)}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Rollback
                </Button>
                ) : null}
              </TableCell>
            ) : null}
          </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
