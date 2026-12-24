import { Suspense, lazy, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Loader2,
  Play,
  RotateCw,
  Rocket,
  Server,
  Square,
  Trash2,
} from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { QueryBoundary } from '@/components/shared/QueryBoundary';
import { EmptyState } from '@/components/shared/EmptyState';
import { ServiceStateBadge } from '@/components/shared/StatusBadge';
import { DeploymentsTable } from '@/features/deployments/DeploymentsTable';
import { DeployStepper } from '@/features/deployments/DeployStepper';
import { LogViewer } from '@/features/services/LogViewer';
import { TrafficCard } from '@/features/services/TrafficCard';
import { MetricsPanel, type MetricsRange } from '@/features/services/MetricsPanel';
import { EnvironmentEditor } from '@/features/services/EnvironmentEditor';
import { ConnectionPanel } from '@/features/services/ConnectionPanel';
import { BuildSettings } from '@/features/services/BuildSettings';
import { PreviewSettings } from '@/features/services/PreviewSettings';
import { AlertMuteSettings } from '@/features/services/AlertMuteSettings';
import { VolumeSettings } from '@/features/services/VolumeSettings';
import { ResourceSettings } from '@/features/services/ResourceSettings';
import { DeployStrategySettings } from '@/features/services/DeployStrategySettings';
import { StorageSettings } from '@/features/services/StorageSettings';
import { useServers } from '@/hooks/useServersQueries';
import { useProxyHosts } from '@/hooks/useProxyHostsQueries';
import { ServiceDomainLinks } from '@/features/services/ServiceDomainLinks';
import { ResourcePressure } from '@/features/services/utils/resourcePressure';
import { EnvironmentPicker } from '@/features/services/EnvironmentPicker';
import { RegistryCredentialPicker } from '@/features/services/RegistryCredentialPicker';
import { BackupsPanel } from '@/features/services/BackupsPanel';
import { DataViewer } from '@/features/services/DataViewer';
import { ServerSettingsCard } from '@/features/services/ServerSettingsCard';
import { SETTINGS_KINDS } from '@/features/services/databaseOptions';
import { DATA_ENGINES } from '@/features/backups/backupLabels';
import { useBackupPermissions, useBackupSubjects } from '@/hooks/useBackups';
import { EditableServiceName } from '@/features/services/EditableServiceName';
import { ServiceDomains } from '@/features/services/ServiceDomains';
import { PlatformPicker } from '@/features/services/PlatformPicker';
import { MoveServiceCard } from '@/features/services/MoveServiceCard';
import { ReleaseCommandSettings } from '@/features/services/ReleaseCommandSettings';
import { ServiceConfigCard } from '@/features/config/ServiceConfigCard';
import {
  KIND_META,
  builderLabel,
  sourceSummary,
} from '@/features/services/serviceMeta';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from '@/components/ui/dialog';
import {
  useService,
  useServiceLogs,
  useServiceMetrics,
  useServiceMetricsHistory,
  useServiceMetricsPeak,
  useServiceTraffic,
} from '@/hooks/useServicesQueries';
import {
  useServiceAction,
  useRemoveService,
} from '@/hooks/useServicesMutations';
import { useServiceDeployments, useRollback } from '@/hooks/useDeploymentsQueries';
import { Format } from '@/lib/format';

const ServiceTerminal = lazy(() =>
  import('@/features/services/ServiceTerminal').then((m) => ({
    default: m.ServiceTerminal,
  })),
);

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <span className="text-muted-foreground shrink-0 text-sm">{label}</span>
      <span
        className="truncate text-sm font-medium tabular-nums"
        translate="no"
      >
        {value}
      </span>
    </div>
  );
}

const SERVICE_TABS = [
  'overview',
  'connect',
  'deployments',
  'logs',
  'terminal',
  'metrics',
  'env',
  'domains',
  'data',
  'backups',
  'settings',
];

export function ServiceDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const activeTab = requestedTab && SERVICE_TABS.includes(requestedTab) ? requestedTab : 'overview';
  const logView = searchParams.get('logs');
  const service = useService(id);
  const logs = useServiceLogs(id);
  const [metricsRange, setMetricsRange] = useState<MetricsRange>('live');
  const metrics = useServiceMetrics(id);
  const metricsHistory = useServiceMetricsHistory(id, metricsRange, metricsRange !== 'live');
  const metricsPeak = useServiceMetricsPeak(id);
  const traffic = useServiceTraffic(id, metricsRange === 'live' ? '1h' : metricsRange);
  const deployments = useServiceDeployments(id);
  const action = useServiceAction(id);
  const removeService = useRemoveService();
  const rollback = useRollback();
  const proxyHosts = useProxyHosts();
  const servers = useServers();
  // What can be backed up, and as what, decides which of the two tabs exist.
  const backupSubject = useBackupSubjects().data?.find((subject) => subject.subject === id);
  const engine = backupSubject?.policy?.engine ?? backupSubject?.suggested.engine;
  const { canManage, canRun: canEditSettings } = useBackupPermissions();
  const canBrowse = canManage && engine !== undefined && DATA_ENGINES.includes(engine);
  const serviceHosts = (proxyHosts.data ?? []).filter((host) => host.serviceId === id);

  const svc = service.data;
  const isRunning = svc?.state === 'running';
  const memoryPressure = ResourcePressure.memory(svc?.usage.memMb ?? 0, svc?.resources.memoryMb ?? 1);
  const cpuPressure = ResourcePressure.cpu(svc?.usage.cpuPct ?? 0, svc?.resources.cpuCores ?? 1);
  const pressureWarning = isRunning ? ResourcePressure.warning(memoryPressure, cpuPressure) : null;

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link to="/services">
          <ArrowLeft className="size-4" aria-hidden="true" /> Services
        </Link>
      </Button>

      <QueryBoundary
        isLoading={service.isLoading}
        isError={service.isError}
        error={service.error}
        onRetry={() => service.refetch()}
        loadingFallback={<Skeleton className="h-24" />}
      >
        {svc ? (
          <>
            <PageHeader
              title={<EditableServiceName id={svc.id} name={svc.name} />}
              description={sourceSummary(svc.source)}
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <ServiceStateBadge state={svc.state} activeDeployment={svc.activeDeployment} />
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={action.isPending}
                    onClick={() => action.mutate('redeploy')}
                  >
                    <Rocket className="size-4" aria-hidden="true" /> Redeploy
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={action.isPending}
                    onClick={() => action.mutate('restart')}
                  >
                    <RotateCw className="size-4" aria-hidden="true" /> Restart
                  </Button>
                  {isRunning ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={action.isPending}
                      onClick={() => action.mutate('stop')}
                    >
                      <Square className="size-4" aria-hidden="true" /> Stop
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={action.isPending}
                      onClick={() => action.mutate('start')}
                    >
                      <Play className="size-4" aria-hidden="true" /> Start
                    </Button>
                  )}
                </div>
              }
            />

            <ServiceDomainLinks
              hosts={serviceHosts}
              legacyDomain={svc.domain}
              canExposePublicly={svc.kind === 'git' || svc.kind === 'image'}
            />

            <Tabs
              value={activeTab}
              onValueChange={(tab) =>
                setSearchParams(
                  (current) => {
                    const next = new URLSearchParams(current);
                    if (tab === 'overview') next.delete('tab');
                    else next.set('tab', tab);
                    return next;
                  },
                  { replace: true },
                )
              }
            >
              <div className="w-full overflow-x-auto">
                <TabsList className="w-fit min-w-full justify-start sm:min-w-0">
                  <TabsTrigger className="flex-none" value="overview">
                    Overview
                  </TabsTrigger>
                  {svc.templateKind ? (
                    <TabsTrigger className="flex-none" value="connect">
                      Connect
                    </TabsTrigger>
                  ) : null}
                  <TabsTrigger className="flex-none" value="deployments">
                    Deployments
                  </TabsTrigger>
                  <TabsTrigger className="flex-none" value="logs">
                    Logs
                  </TabsTrigger>
                  <TabsTrigger className="flex-none" value="terminal">
                    Terminal
                  </TabsTrigger>
                  <TabsTrigger className="flex-none" value="metrics">
                    Metrics
                  </TabsTrigger>
                  <TabsTrigger className="flex-none" value="env">
                    Variables
                  </TabsTrigger>
                  <TabsTrigger className="flex-none" value="domains">
                    Domains
                  </TabsTrigger>
                  {canBrowse ? (
                    <TabsTrigger className="flex-none" value="data">
                      Data
                    </TabsTrigger>
                  ) : null}
                  {backupSubject ? (
                    <TabsTrigger className="flex-none" value="backups">
                      Backups
                    </TabsTrigger>
                  ) : null}
                  <TabsTrigger className="flex-none" value="settings">
                    Settings
                  </TabsTrigger>
                </TabsList>
              </div>

              {svc.templateKind ? (
                <TabsContent value="connect" className="mt-4">
                  <ConnectionPanel serviceId={svc.id} />
                </TabsContent>
              ) : null}

              {canBrowse ? (
                <TabsContent value="data" className="mt-4">
                  <DataViewer serviceId={svc.id} />
                </TabsContent>
              ) : null}

              {backupSubject ? (
                <TabsContent value="backups" className="mt-4">
                  <BackupsPanel subject={backupSubject} />
                </TabsContent>
              ) : null}

              <TabsContent value="overview" className="mt-4">
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <Card>
                    <CardContent className="divide-border divide-y">
                      <DetailRow
                        label="Kind"
                        value={KIND_META[svc.kind].label}
                      />
                      <DetailRow label="Source" value={sourceSummary(svc.source)} />
                      {builderLabel(svc.source) ? (
                        <DetailRow
                          label="Builder"
                          value={builderLabel(svc.source)!}
                        />
                      ) : null}
                      <DetailRow label="Server" value={svc.serverName} />
                      <DetailRow label="Replicas" value={String(svc.replicas)} />
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="divide-border divide-y">
                      {pressureWarning ? (
                        <p
                          role="alert"
                          className="border-warning/30 bg-warning/10 text-warning my-2 rounded-md border px-3 py-2 text-xs"
                        >
                          {pressureWarning}
                        </p>
                      ) : null}
                      <DetailRow
                        label="CPU limit"
                        value={Format.cpu(svc.resources.cpuCores)}
                      />
                      <DetailRow
                        label="Memory limit"
                        value={Format.bytes(svc.resources.memoryMb)}
                      />
                      {svc.diskGb ? (
                        <DetailRow
                          label="Disk allocation"
                          value={`${svc.diskGb} GB (planning only)`}
                        />
                      ) : null}
                      <DetailRow
                        label="CPU usage"
                        value={`${Format.percent(svc.usage.cpuPct)} (${Format.percent(cpuPressure.ratio * 100)} of limit)`}
                      />
                      <DetailRow
                        label="Memory usage"
                        value={`${Format.bytes(svc.usage.memMb)} (${Format.percent(memoryPressure.ratio * 100)} of limit)`}
                      />
                      <DetailRow
                        label="Created"
                        value={Format.dateTime(svc.createdAt)}
                      />
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>

              <TabsContent value="deployments" className="mt-4 space-y-4">
                {deployments.data?.[0] ? (
                  <Card className="py-0">
                    <DeployStepper
                      deployment={deployments.data[0]}
                      logs={logs.data ?? []}
                      sourceKind={svc.source.kind}
                      serviceId={svc.id}
                    />
                  </Card>
                ) : null}
                <Card className="py-0">
                  <CardContent className="p-0">
                    <QueryBoundary
                      isLoading={deployments.isLoading}
                      isError={deployments.isError}
                      error={deployments.error}
                      onRetry={() => deployments.refetch()}
                    >
                      {(deployments.data ?? []).length === 0 ? (
                        <div className="p-6">
                          <EmptyState
                            icon={Rocket}
                            title="No deployments yet"
                            description="Push to the connected branch or trigger a manual deploy."
                          />
                        </div>
                      ) : (
                        <DeploymentsTable
                          deployments={deployments.data ?? []}
                          serviceState={svc.state}
                          onViewBuildLogs={() =>
                            setSearchParams({ tab: 'logs', logs: 'build' })
                          }
                          onRollback={(depId) => rollback.mutate(depId)}
                          rollbackPendingId={
                            rollback.isPending
                              ? (rollback.variables as string)
                              : undefined
                          }
                        />
                      )}
                    </QueryBoundary>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="logs" className="mt-4">
                <QueryBoundary
                  isLoading={logs.isLoading}
                  isError={logs.isError}
                  error={logs.error}
                  onRetry={() => logs.refetch()}
                  loadingFallback={<Skeleton className="h-[460px]" />}
                >
                  <div className="mb-2 flex gap-1" role="group" aria-label="Log source">
                    <Button
                      size="sm"
                      variant={logView === 'build' ? 'outline' : 'secondary'}
                      aria-pressed={logView !== 'build'}
                      onClick={() => setSearchParams({ tab: 'logs' })}
                    >
                      Runtime
                    </Button>
                    <Button
                      size="sm"
                      variant={logView === 'build' ? 'secondary' : 'outline'}
                      aria-pressed={logView === 'build'}
                      onClick={() => setSearchParams({ tab: 'logs', logs: 'build' })}
                    >
                      Build
                    </Button>
                  </div>
                  <LogViewer
                    key={logView ?? 'runtime'}
                    lines={logs.data ?? []}
                    serviceName={svc?.name}
                    streams={logView === 'build' ? ['build'] : ['stdout', 'stderr']}
                  />
                </QueryBoundary>
              </TabsContent>

              <TabsContent value="terminal" className="mt-4">
                <Suspense fallback={<Skeleton className="h-[520px]" />}>
                  <ServiceTerminal serviceId={svc.id} />
                </Suspense>
              </TabsContent>

              <TabsContent value="metrics" className="mt-4">
                <QueryBoundary
                  isLoading={metricsRange === 'live' ? metrics.isLoading : metricsHistory.isLoading}
                  isError={metricsRange === 'live' ? metrics.isError : metricsHistory.isError}
                  error={metricsRange === 'live' ? metrics.error : metricsHistory.error}
                  onRetry={() => (metricsRange === 'live' ? metrics.refetch() : metricsHistory.refetch())}
                  loadingFallback={<Skeleton className="h-56" />}
                >
                  <MetricsPanel
                    points={(metricsRange === 'live' ? metrics.data : metricsHistory.data) ?? []}
                    peak={metricsPeak.data}
                    range={metricsRange}
                    onRangeChange={setMetricsRange}
                  />
                </QueryBoundary>
                {traffic.data ? <TrafficCard traffic={traffic.data} /> : null}
              </TabsContent>

              <TabsContent value="env" className="mt-4">
                <EnvironmentEditor serviceId={svc.id} />
              </TabsContent>

              <TabsContent value="domains" className="mt-4">
                <ServiceDomains service={svc} />
              </TabsContent>

              <TabsContent value="settings" className="mt-4 space-y-4">
                {!svc.previewOfId ? <ServiceConfigCard service={svc} /> : null}
                {svc.source.kind === 'git' ? (
                  <BuildSettings
                    serviceId={svc.id}
                    build={svc.source.build}
                    repo={svc.source.repo}
                    branch={svc.source.branch}
                  />
                ) : null}
                {svc.source.kind === 'git' && !svc.previewOfId ? (
                  <PreviewSettings
                    serviceId={svc.id}
                    enabled={svc.previewsEnabled}
                    branch={svc.source.branch}
                  />
                ) : null}
                <EnvironmentPicker serviceId={svc.id} environmentId={svc.environmentId} />
                <VolumeSettings
                  serviceId={svc.id}
                  volumePath={svc.volumePath}
                  managedByTemplate={Boolean(svc.templateKind)}
                />
                <DeployStrategySettings service={svc} />
                <StorageSettings service={svc} server={servers.data?.find((item) => item.id === svc.serverId)} />
                <ResourceSettings serviceId={svc.id} resources={svc.resources} />
                <AlertMuteSettings serviceId={svc.id} muted={svc.alertsMuted} />
                <RegistryCredentialPicker
                  serviceId={svc.id}
                  registryCredentialId={svc.registryCredentialId}
                />
                {svc.templateKind && SETTINGS_KINDS.has(svc.templateKind) && canEditSettings ? (
                  <ServerSettingsCard serviceId={svc.id} />
                ) : null}
                <ReleaseCommandSettings serviceId={svc.id} value={svc.releaseCommand} />
                <PlatformPicker serviceId={svc.id} value={svc.targetPlatform} />
                <MoveServiceCard service={svc} servers={servers.data ?? []} hasDomains={Boolean(svc.domain)} />
                <Card className="border-destructive/30">
                  <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-medium">Delete this service</p>
                      <p className="text-muted-foreground text-sm">
                        Stops and removes the container. This cannot be undone.
                      </p>
                    </div>
                    <Dialog>
                      <DialogTrigger asChild>
                        <Button variant="destructive">
                          <Trash2 className="size-4" aria-hidden="true" /> Delete service
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>Delete {svc.name}?</DialogTitle>
                          <DialogDescription>
                            The agent will stop and remove the container on{' '}
                            {svc.serverName}. Volumes are preserved unless
                            detached separately.
                          </DialogDescription>
                        </DialogHeader>
                        <DialogFooter>
                          <DialogClose asChild>
                            <Button variant="outline">Cancel</Button>
                          </DialogClose>
                          <Button
                            variant="destructive"
                            disabled={removeService.isPending}
                            onClick={() =>
                              removeService.mutate(svc.id, {
                                onSuccess: () => navigate('/services'),
                              })
                            }
                          >
                            {removeService.isPending ? (
                              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                            ) : null}
                            Delete
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  </CardContent>
                </Card>
                <Button asChild variant="ghost" className="mt-4">
                  <Link to={`/servers/${svc.serverId}`}>
                    <Server className="size-4" aria-hidden="true" /> View host server
                  </Link>
                </Button>
              </TabsContent>
            </Tabs>
          </>
        ) : null}
      </QueryBoundary>
    </div>
  );
}
