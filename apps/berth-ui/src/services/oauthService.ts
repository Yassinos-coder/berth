import { BaseApiClient } from '@/services/baseApiClient';
import type { ApiTokenScope } from '@/interfaces';

export type AuthorizeParams = Record<string, string>;

export interface AuthorizeInfo {
  clientName: string;
  redirectHost?: string;
  requestedScope: ApiTokenScope;
}

export interface OAuthGrant {
  id: string;
  clientName: string;
  scope: ApiTokenScope;
  createdAt: string;
  lastUsedAt: string | null;
}

class OAuthService extends BaseApiClient {
  protected resource = 'oauth';

  info(params: AuthorizeParams): Promise<AuthorizeInfo> {
    return this.get<AuthorizeInfo>(`/authorize/info?${new URLSearchParams(params).toString()}`);
  }

  approve(params: AuthorizeParams, scope: ApiTokenScope): Promise<{ redirectTo: string }> {
    return this.post<{ redirectTo: string }>('/authorize/approve', { params, scope });
  }

  deny(params: AuthorizeParams): Promise<{ redirectTo: string }> {
    return this.post<{ redirectTo: string }>('/authorize/deny', { params });
  }

  grants(): Promise<OAuthGrant[]> {
    return this.get<OAuthGrant[]>('/grants');
  }

  revokeGrant(id: string): Promise<void> {
    return this.delete<void>(`/grants/${id}`);
  }
}

export const oauthService = new OAuthService();
