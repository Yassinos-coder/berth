import { BaseApiClient } from '@/services/baseApiClient';
import type { AuthUser } from '@/interfaces';

export interface SsoPublicInfo {
  enabled: boolean;
  name: string | null;
}

export interface SsoConfig {
  name: string;
  issuer: string;
  clientId: string;
  enabled: boolean;
  roleClaim: string;
  adminValues: string[];
  deployerValues: string[];
  viewerValues: string[];
  allowedDomains: string[];
  autoProvision: boolean;
}

export interface SsoSettingsData {
  config: SsoConfig | null;
  endpoints: { redirectUri: string; initiateLoginUri: string; backchannelLogoutUri: string };
}

export type SsoCallbackResult = { user: AuthUser } | { mfaRequired: true };

class SsoService extends BaseApiClient {
  protected resource = 'auth/sso';

  publicInfo(): Promise<SsoPublicInfo> {
    return this.get<SsoPublicInfo>();
  }

  settings(): Promise<SsoSettingsData> {
    return this.get<SsoSettingsData>('/config');
  }

  start(issuer?: string): Promise<{ url: string }> {
    return this.post<{ url: string }>('/start', issuer ? { issuer } : {});
  }

  callback(query: string): Promise<SsoCallbackResult> {
    return this.post<SsoCallbackResult>('/callback', { query });
  }

  save(config: SsoConfig & { clientSecret?: string }): Promise<SsoSettingsData> {
    return this.put<SsoSettingsData>('/config', config);
  }

  remove(): Promise<void> {
    return this.delete<void>('/config');
  }
}

export const ssoService = new SsoService();
