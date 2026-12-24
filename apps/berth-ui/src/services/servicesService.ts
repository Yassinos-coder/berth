import { BaseApiClient } from '@/services/baseApiClient';
import type {
  Connection,
  EdgeTraffic,
  LogLine,
  MetricPeak,
  MetricPoint,
  Service,
} from '@/interfaces';
import type { EnvVar } from '@berth/protocol';

export interface CreateServicePayload {
  name: string;
  kind: Service['kind'];
  serverId: string;
  resources: Service['resources'];
  source?: Service['source'];
  domain?: string;
  template?: string;
  username?: string;
  password?: string;
  diskGb?: number;
  volumePath?: string;
  publicNetworking?: boolean;
  environmentId?: string;
  env?: { key: string; value: string; isSecret?: boolean }[];
  serverSettings?: string[];
  initScripts?: { name: string; content: string }[];
}

export interface UpdateServicePayload {
  name?: string;
  rootDirectory?: string;
  buildCommand?: string;
  startCommand?: string;
  dockerfilePath?: string;
  builder?: 'auto' | 'railpack' | 'nixpacks' | 'dockerfile';
  registryCredentialId?: string;
  targetPlatform?: 'linux/amd64' | 'linux/arm64';
  releaseCommand?: string;
  previewsEnabled?: boolean;
  alertsMuted?: boolean;
  deployStrategy?: 'rolling' | 'recreate';
  stopGracePeriodSeconds?: number;
  autoRollback?: boolean;
  diskGb?: number;
  enforceDiskLimit?: boolean;
  resources?: Pick<Service['resources'], 'cpuCores' | 'memoryMb'>;
  volumePath?: string;
}

export type ServiceAction = 'start' | 'stop' | 'restart' | 'redeploy';

class ServicesService extends BaseApiClient {
  protected resource = 'services';

  list(): Promise<Service[]> {
    return this.get<Service[]>();
  }

  getById(id: string): Promise<Service> {
    return this.get<Service>(`/${id}`);
  }

  logs(id: string): Promise<LogLine[]> {
    return this.get<LogLine[]>(`/${id}/logs`);
  }

  metrics(id: string): Promise<MetricPoint[]> {
    return this.get<MetricPoint[]>(`/${id}/metrics`);
  }

  metricsHistory(id: string, range: string): Promise<MetricPoint[]> {
    return this.get<MetricPoint[]>(`/${id}/metrics/history?range=${range}`);
  }

  move(id: string, payload: { serverId: string; confirmDataLoss?: boolean }): Promise<Service> {
    return this.post<Service>(`/${id}/move`, payload);
  }

  traffic(id: string, range: string): Promise<EdgeTraffic> {
    return this.get<EdgeTraffic>(`/${id}/traffic?range=${range}`);
  }

  metricsPeak(id: string): Promise<MetricPeak> {
    return this.get<MetricPeak>(`/${id}/metrics/peak`);
  }

  connection(id: string): Promise<Connection> {
    return this.get<Connection>(`/${id}/connection`);
  }

  create(payload: CreateServicePayload): Promise<Service> {
    return this.post<Service>('', payload);
  }

  update(id: string, payload: UpdateServicePayload): Promise<Service> {
    return this.patch<Service>(`/${id}`, payload);
  }

  addInternalDomain(id: string, domain?: string): Promise<Service> {
    return this.post<Service>(`/${id}/internal-domains`, { domain });
  }

  removeInternalDomain(id: string, domain: string): Promise<Service> {
    return this.delete<Service>(
      `/${id}/internal-domains/${encodeURIComponent(domain)}`,
    );
  }

  getEnv(id: string): Promise<EnvVar[]> {
    return this.get<EnvVar[]>(`/${id}/env`);
  }

  serverSettings(id: string): Promise<{ supported: boolean; settings: string[] }> {
    return this.get(`/${id}/server-settings`);
  }

  saveServerSettings(id: string, settings: string[]): Promise<{ supported: boolean; settings: string[] }> {
    return this.request(`/${id}/server-settings`, { method: 'PUT', body: JSON.stringify({ settings }) });
  }

  setEnv(id: string, env: EnvVar[]): Promise<EnvVar[]> {
    return this.put<EnvVar[]>(`/${id}/env`, { env });
  }

  setState(id: string, action: ServiceAction): Promise<{ ok: boolean }> {
    return this.post<{ ok: boolean }>(`/${id}/${action}`);
  }

  remove(id: string): Promise<void> {
    return this.delete<void>(`/${id}`);
  }
}

export const servicesService = new ServicesService();
