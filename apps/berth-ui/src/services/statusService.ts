import { BaseApiClient } from '@/services/baseApiClient';
import type { DnsCheck } from '@/services/proxyHostsService';
import type {
  Incident,
  IncidentInput,
  IncidentStatus,
  PublicStatusData,
  StatusPage,
  StatusPageInput,
} from '@/interfaces/status';

const API_BASE = import.meta.env.VITE_API_BASE ?? '/api';

class StatusPagesApi extends BaseApiClient {
  protected resource = 'status-pages';
  list() {
    return this.get<StatusPage[]>();
  }
  dnsCheck(domain: string) {
    return this.get<DnsCheck>(`/dns-check?domain=${encodeURIComponent(domain)}`);
  }
  create(input: StatusPageInput) {
    return this.post<StatusPage>('', input);
  }
  update(id: string, input: Partial<StatusPageInput>) {
    return this.patch<StatusPage>(`/${id}`, input);
  }
  remove(id: string) {
    return this.delete<void>(`/${id}`);
  }
}

class IncidentsApi extends BaseApiClient {
  protected resource = 'incidents';
  list() {
    return this.get<Incident[]>();
  }
  create(input: IncidentInput) {
    return this.post<Incident>('', input);
  }
  addUpdate(id: string, status: IncidentStatus, message: string) {
    return this.post<Incident>(`/${id}/updates`, { status, message });
  }
  remove(id: string) {
    return this.delete<void>(`/${id}`);
  }
}

async function publicStatus(path: string): Promise<PublicStatusData> {
  const response = await fetch(`${API_BASE}/${path}`);
  if (!response.ok) throw new Error(response.status === 404 ? 'not-found' : 'unavailable');
  return response.json() as Promise<PublicStatusData>;
}

export const statusPagesService = new StatusPagesApi();
export const incidentsService = new IncidentsApi();
export const statusService = {
  forSlug: (slug: string) => publicStatus(`status/${encodeURIComponent(slug)}`),
  forHost: () => publicStatus('status-host'),
};
