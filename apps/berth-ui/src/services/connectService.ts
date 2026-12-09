import { BaseApiClient } from '@/services/baseApiClient';
import type { ApiTokenScope } from '@/interfaces';

export interface ConnectRequestInfo {
  clientName: string;
  requestedScope: ApiTokenScope;
  expiresAt: string;
}

export interface ApproveConnectPayload {
  code: string;
  scope: ApiTokenScope;
  expiresInDays?: number;
}

class ConnectService extends BaseApiClient {
  protected resource = 'connect';

  describe(code: string): Promise<ConnectRequestInfo> {
    return this.get<ConnectRequestInfo>(`/request?code=${encodeURIComponent(code)}`);
  }

  approve(payload: ApproveConnectPayload): Promise<void> {
    return this.post<void>('/approve', payload);
  }

  deny(code: string): Promise<void> {
    return this.post<void>('/deny', { code });
  }
}

export const connectService = new ConnectService();
