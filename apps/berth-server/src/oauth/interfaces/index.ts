import type { ApiTokenScope } from '@prisma/client';

export interface AuthorizeParams {
  response_type?: string;
  client_id?: string;
  redirect_uri?: string;
  code_challenge?: string;
  code_challenge_method?: string;
  state?: string;
  scope?: string;
  resource?: string;
}

export interface ParsedAuthorize {
  clientId: string;
  clientName: string;
  redirectUri: string;
  codeChallenge: string;
  state?: string;
  requestedScope: ApiTokenScope;
  resource?: string;
}

export interface AuthorizeInfoDto {
  clientName: string;
  /** Where the browser is sent afterwards, so a look-alike app name pointing elsewhere is visible. */
  redirectHost: string;
  requestedScope: ApiTokenScope;
}

export interface OAuthGrantDto {
  id: string;
  clientName: string;
  scope: ApiTokenScope;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: ApiTokenScope;
}
