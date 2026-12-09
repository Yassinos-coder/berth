import type { ApiTokenKind, ApiTokenScope, Role } from '@prisma/client';

export interface ApiTokenDto {
  id: string;
  name: string;
  tokenPrefix: string;
  scope: ApiTokenScope;
  kind: ApiTokenKind;
  clientName: string | null;
  lastUsedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface CreatedApiTokenDto extends ApiTokenDto {
  token: string;
}

export interface AuthenticatedApiToken {
  id: string;
  orgId: string;
  userId: string;
  /** Already capped by the token scope. */
  role: Role;
  scope: ApiTokenScope;
  expiresAt: Date | null;
}
