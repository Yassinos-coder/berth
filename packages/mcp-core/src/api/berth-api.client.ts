import type {
  BerthConfig,
  ConfigExport,
  ConfigStackSync,
  ServiceConfigStatus,
  DeploymentSummary,
  EnvEntry,
  LogLine,
  EnrollmentSummary,
  ProxyHostSummary,
  ServerSummary,
  ServiceAction,
  ServiceSummary,
} from '../interfaces.js';
import { ServiceResolverUtil } from '../utils/service-resolver.util.js';

const REQUEST_TIMEOUT_MS = 30_000;

export class BerthApiClient {
  constructor(private readonly config: BerthConfig) {}

  listServices(): Promise<ServiceSummary[]> {
    return this.request<ServiceSummary[]>('GET', '/services');
  }

  getService(id: string): Promise<ServiceSummary> {
    return this.request<ServiceSummary>('GET', `/services/${encodeURIComponent(id)}`);
  }

  metrics(id: string): Promise<unknown> {
    return this.request('GET', `/services/${encodeURIComponent(id)}/metrics`);
  }

  listServers(): Promise<ServerSummary[]> {
    return this.request<ServerSummary[]>('GET', '/servers');
  }

  listProxyHosts(): Promise<ProxyHostSummary[]> {
    return this.request<ProxyHostSummary[]>('GET', '/proxy-hosts');
  }

  async findService(reference: string): Promise<ServiceSummary> {
    return ServiceResolverUtil.resolve(await this.listServices(), reference);
  }

  async findServer(reference: string): Promise<ServerSummary> {
    const wanted = reference.trim().toLowerCase();
    const servers = await this.listServers();
    const match = servers.find((item) => item.id === reference || item.name.toLowerCase() === wanted);
    if (!match) throw new Error(`No server "${reference}". Known: ${servers.map((item) => item.name).join(', ') || 'none'}`);
    return match;
  }

  async findProxyHost(domain: string, path = '/'): Promise<ProxyHostSummary> {
    const wanted = domain.trim().toLowerCase();
    const match = (await this.listProxyHosts()).find(
      (host) => host.domain.toLowerCase() === wanted && (host.path ?? '/') === path,
    );
    if (!match) throw new Error(`No proxy host for ${domain}${path === '/' ? '' : path}`);
    return match;
  }

  createProxyHost(body: Record<string, unknown>): Promise<ProxyHostSummary> {
    return this.request<ProxyHostSummary>('POST', '/proxy-hosts', body);
  }

  updateProxyHost(id: string, body: Record<string, unknown>): Promise<ProxyHostSummary> {
    return this.request<ProxyHostSummary>('PATCH', `/proxy-hosts/${encodeURIComponent(id)}`, body);
  }

  deleteProxyHost(id: string): Promise<void> {
    return this.request<void>('DELETE', `/proxy-hosts/${encodeURIComponent(id)}`);
  }

  createService(body: Record<string, unknown>): Promise<ServiceSummary> {
    return this.request<ServiceSummary>('POST', '/services', body);
  }

  updateService(id: string, body: Record<string, unknown>): Promise<ServiceSummary> {
    return this.request<ServiceSummary>('PATCH', `/services/${encodeURIComponent(id)}`, body);
  }

  scaleService(id: string, body: Record<string, unknown>): Promise<ServiceSummary> {
    return this.request<ServiceSummary>('POST', `/services/${encodeURIComponent(id)}/scale`, body);
  }

  deleteService(id: string): Promise<void> {
    return this.request<void>('DELETE', `/services/${encodeURIComponent(id)}`);
  }

  listTemplates(): Promise<unknown> {
    return this.request('GET', '/templates');
  }

  listEnvironments(): Promise<unknown> {
    return this.request('GET', '/environments');
  }

  createEnvironment(body: Record<string, unknown>): Promise<unknown> {
    return this.request('POST', '/environments', body);
  }

  assignEnvironment(serviceId: string, environmentId: string | null): Promise<unknown> {
    return this.request('PATCH', `/environments/assign/${encodeURIComponent(serviceId)}`, { environmentId });
  }

  enrollServer(name: string, storageBudgetGb?: number): Promise<EnrollmentSummary> {
    return this.request<EnrollmentSummary>('POST', '/servers/enroll', { name, storageBudgetGb });
  }

  reenrollServer(id: string): Promise<EnrollmentSummary> {
    return this.request<EnrollmentSummary>('POST', `/servers/${encodeURIComponent(id)}/reenroll`);
  }

  serviceAction(id: string, action: ServiceAction): Promise<unknown> {
    return this.request('POST', `/services/${encodeURIComponent(id)}/${action}`);
  }

  logs(id: string): Promise<LogLine[]> {
    return this.request<LogLine[]>('GET', `/services/${encodeURIComponent(id)}/logs`);
  }

  deployments(serviceId?: string): Promise<DeploymentSummary[]> {
    const query = serviceId ? `?serviceId=${encodeURIComponent(serviceId)}` : '';
    return this.request<DeploymentSummary[]>('GET', `/deployments${query}`);
  }

  rollback(deploymentId: string): Promise<{ ok: boolean }> {
    return this.request('POST', `/deployments/${encodeURIComponent(deploymentId)}/rollback`);
  }

  env(id: string): Promise<EnvEntry[]> {
    return this.request<EnvEntry[]>('GET', `/services/${encodeURIComponent(id)}/env`);
  }

  setEnv(id: string, env: EnvEntry[]): Promise<EnvEntry[]> {
    return this.request<EnvEntry[]>('PUT', `/services/${encodeURIComponent(id)}/env`, { env });
  }

  configStatus(id: string): Promise<ServiceConfigStatus> {
    return this.request<ServiceConfigStatus>('GET', `/services/${encodeURIComponent(id)}/config`);
  }

  exportConfig(id: string): Promise<ConfigExport> {
    return this.request<ConfigExport>('GET', `/services/${encodeURIComponent(id)}/config/export`);
  }

  revertConfig(id: string, paths?: string[]): Promise<ServiceConfigStatus> {
    return this.request<ServiceConfigStatus>('POST', `/services/${encodeURIComponent(id)}/config/revert`, paths ? { paths } : {});
  }

  syncConfigStack(stackId: string, document?: string): Promise<ConfigStackSync> {
    return this.request<ConfigStackSync>(
      'POST',
      `/config/stacks/${encodeURIComponent(stackId)}/sync`,
      document === undefined ? {} : { document },
    );
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${this.config.apiBase ?? `${this.config.url}/api`}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.config.token}`,
        'X-Berth-Client': this.config.client ?? 'cli',
        ...this.config.headers,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }).catch((error: Error) => {
      throw new Error(`Could not reach ${this.config.url}: ${error.message}`);
    });

    if (!response.ok) throw new Error(await this.describeFailure(response));
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  private async describeFailure(response: Response): Promise<string> {
    const text = await response.text().catch(() => '');
    let message = text;
    try {
      const parsed = JSON.parse(text) as { message?: string | string[] };
      message = Array.isArray(parsed.message) ? parsed.message.join(', ') : (parsed.message ?? text);
    } catch {
      message = text;
    }
    if (response.status === 401) return `Unauthorized: ${message || 'check your API token'}`;
    if (response.status === 403) return `Forbidden: ${message || 'your token role cannot do this'}`;
    return `${response.status} ${response.statusText}${message ? `: ${message}` : ''}`;
  }
}
