import { BaseApiClient } from '@/services/baseApiClient';
import type {
  PanelDomainSettings,
  PanelHttpSettings,
  ResourceSettings,
  SystemVersion,
} from '@/interfaces';

class SystemService extends BaseApiClient {
  protected resource = 'system';

  version(): Promise<SystemVersion> {
    return this.get<SystemVersion>('/version');
  }

  update(): Promise<{ started: boolean }> {
    return this.post<{ started: boolean }>('/update');
  }

  resourceSettings(): Promise<ResourceSettings> {
    return this.get<ResourceSettings>('/resource-settings');
  }

  updateResourceSettings(enabled: boolean): Promise<ResourceSettings> {
    return this.patch<ResourceSettings>('/resource-settings', { enabled });
  }

  panelDomain(): Promise<PanelDomainSettings> {
    return this.get<PanelDomainSettings>('/panel-domain');
  }

  panelHttpSettings(): Promise<PanelHttpSettings> {
    return this.get<PanelHttpSettings>('/panel-http-settings');
  }

  updatePanelHttpSettings(enabled: boolean): Promise<PanelHttpSettings> {
    return this.patch<PanelHttpSettings>('/panel-http-settings', { enabled });
  }

  updatePanelDomain(domain: string): Promise<PanelDomainSettings> {
    return this.patch<PanelDomainSettings>('/panel-domain', { domain });
  }
}

export const systemService = new SystemService();
