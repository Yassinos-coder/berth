import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { LogLine, MetricPoint } from '@/interfaces';
import type { LiveEntity, LiveMessage } from '@/lib/liveSocket';
import { queryKeys } from '@/lib/queryClient';

const MAX_LOG_LINES = 3500;
const MAX_METRIC_POINTS = 120;

/** The service list and a service's own record, not its logs, variables or settings. */
const isServiceRecord = (key: QueryKey) => key[0] === 'services' && key.length <= 2;
const isConfig = (key: QueryKey) => (key[0] === 'services' && key[2] === 'config') || key[0] === 'config' && key[1] === 'stacks';
const startsWith = (prefix: string) => (key: QueryKey) => key[0] === prefix;

const AFFECTED: Record<LiveEntity, ((key: QueryKey) => boolean)[]> = {
  services: [isServiceRecord, startsWith('dashboard')],
  servers: [startsWith('servers'), startsWith('dashboard')],
  deployments: [startsWith('deployments'), isServiceRecord, startsWith('dashboard')],
  backups: [startsWith('backups')],
  proxyHosts: [(key) => key[0] === 'proxyHosts' && key.length === 1],
  environments: [startsWith('environments'), isServiceRecord],
  activity: [startsWith('dashboard')],
  team: [startsWith('team')],
  config: [isConfig],
  advisor: [startsWith('advisor')],
  usage: [isServiceRecord, startsWith('dashboard')],
  statusPages: [startsWith('statusPages'), startsWith('incidents')],
  incidents: [startsWith('incidents')],
};

/** Applies a live message to the query cache. */
export class LiveCache {
  static apply(client: QueryClient, message: LiveMessage): void {
    switch (message.type) {
      case 'changed': {
        const tests = message.entities.flatMap((entity) => AFFECTED[entity] ?? []);
        void client.invalidateQueries({ predicate: (query) => tests.some((test) => test(query.queryKey)) });
        return;
      }
      case 'logs':
        client.setQueryData<LogLine[]>(queryKeys.serviceLogs(message.serviceId), (current) => LiveCache.appendLines(current, message.lines));
        return;
      case 'metric':
        client.setQueryData<MetricPoint[]>(queryKeys.serviceMetrics(message.serviceId), (current) =>
          current ? [...current, message.point].slice(-MAX_METRIC_POINTS) : current,
        );
        return;
      case 'watching':
        void client.invalidateQueries({ queryKey: queryKeys.serviceMetrics(message.serviceId), exact: true });
        void client.invalidateQueries({ queryKey: queryKeys.serviceLogs(message.serviceId) });
        return;
      case 'logs-reset':
        void client.invalidateQueries({ queryKey: queryKeys.serviceLogs(message.serviceId) });
        return;
      case 'resync':
        void client.invalidateQueries();
    }
  }

  static appendLines(current: LogLine[] | undefined, lines: LogLine[]): LogLine[] | undefined {
    if (!current) return current;
    const known = new Set(current.map((line) => line.id));
    const fresh = lines.filter((line) => !known.has(line.id));
    return fresh.length === 0 ? current : [...current, ...fresh].slice(-MAX_LOG_LINES);
  }
}
