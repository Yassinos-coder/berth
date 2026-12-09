import type { ApiTokenScope } from '@prisma/client';

export interface ConnectStartDto {
  deviceSecret: string;
  userCode: string;
  verifyPath: string;
  expiresIn: number;
  interval: number;
}

export type ConnectPollDto =
  | { status: 'pending' }
  | { status: 'approved'; token: string; scope: ApiTokenScope }
  | { status: 'denied' }
  | { status: 'expired' };

export interface ConnectRequestInfoDto {
  clientName: string;
  requestedScope: ApiTokenScope;
  expiresAt: string;
}
