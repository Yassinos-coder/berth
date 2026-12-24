import type { Role } from '@prisma/client';
import type { AuthUserDto } from '../../auth/interfaces';

export interface SsoPublicInfo {
  enabled: boolean;
  name: string | null;
}

export interface SsoConfigDto {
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

/** What the owner copies into the identity provider. */
export interface SsoEndpoints {
  redirectUri: string;
  initiateLoginUri: string;
  backchannelLogoutUri: string;
}

export interface SsoSettingsDto {
  config: SsoConfigDto | null;
  endpoints: SsoEndpoints;
}

/** Kept in an encrypted cookie between leaving for the provider and coming back. */
export interface SsoTransaction {
  state: string;
  nonce: string;
  codeVerifier: string;
  expiresAt: number;
}

export interface SsoClaims {
  subject: string;
  email: string;
  emailVerified: boolean;
  name: string;
  roles: string[];
}

export type SsoRole = Exclude<Role, 'owner'>;

export type SsoCallbackResult =
  | { mfaRequired: true; mfaToken: string }
  | { mfaRequired: false; token: string; user: AuthUserDto };
