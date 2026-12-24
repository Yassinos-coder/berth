import { BadGatewayException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import * as oidc from 'openid-client';
import type { SsoTransaction } from '../interfaces';

export interface OidcProviderCredentials {
  issuer: string;
  clientId: string;
  clientSecret: string;
}

const LOGOUT_EVENT = 'http://schemas.openid.net/event/backchannel-logout';
const DISCOVERY_TTL_MS = 10 * 60 * 1000;

/** The OpenID Connect protocol work: discovery, the code flow with PKCE, and logout tokens. */
@Injectable()
export class OidcClientService {
  private readonly logger = new Logger(OidcClientService.name);
  private readonly discovered = new Map<string, { at: number; config: Promise<oidc.Configuration> }>();

  async authorizationUrl(provider: OidcProviderCredentials, redirectUri: string): Promise<{ url: string; transaction: Omit<SsoTransaction, 'expiresAt'> }> {
    const config = await this.configuration(provider);
    const codeVerifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const url = oidc.buildAuthorizationUrl(config, {
      redirect_uri: redirectUri,
      scope: 'openid email profile',
      code_challenge: await oidc.calculatePKCECodeChallenge(codeVerifier),
      code_challenge_method: 'S256',
      state,
      nonce,
    });
    return { url: url.href, transaction: { state, nonce, codeVerifier } };
  }

  /** Exchanges the code and returns the claims of the verified ID token. */
  async exchange(provider: OidcProviderCredentials, callbackUrl: URL, transaction: SsoTransaction): Promise<Record<string, unknown>> {
    const config = await this.configuration(provider);
    try {
      const tokens = await oidc.authorizationCodeGrant(config, callbackUrl, {
        pkceCodeVerifier: transaction.codeVerifier,
        expectedState: transaction.state,
        expectedNonce: transaction.nonce,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      if (!claims) throw new Error('the provider returned no ID token');
      return claims;
    } catch (error) {
      this.logger.warn(`sign-in refused: ${error instanceof Error ? error.message : String(error)}`);
      throw new UnauthorizedException('The identity provider did not confirm this sign-in');
    }
  }

  /** Verifies an OpenID Connect back-channel logout token and returns whose session ended. */
  async logoutSubject(provider: OidcProviderCredentials, logoutToken: string): Promise<string> {
    const metadata = (await this.configuration(provider)).serverMetadata();
    if (!metadata.jwks_uri) throw new UnauthorizedException('Invalid logout token');
    try {
      const { payload } = await jwtVerify(logoutToken, createRemoteJWKSet(new URL(metadata.jwks_uri)), {
        issuer: metadata.issuer,
        audience: provider.clientId,
        maxTokenAge: '5m',
      });
      const events = payload.events as Record<string, unknown> | undefined;
      if (!events?.[LOGOUT_EVENT] || payload.nonce !== undefined || !payload.sub) throw new Error('not a logout token');
      return payload.sub;
    } catch (error) {
      this.logger.warn(`logout token refused: ${error instanceof Error ? error.message : String(error)}`);
      throw new UnauthorizedException('Invalid logout token');
    }
  }

  private configuration(provider: OidcProviderCredentials): Promise<oidc.Configuration> {
    const key = `${provider.issuer}\n${provider.clientId}\n${provider.clientSecret}`;
    const cached = this.discovered.get(key);
    if (cached && Date.now() - cached.at < DISCOVERY_TTL_MS) return cached.config;

    // Plain HTTP is for a provider on the developer's own machine only.
    const insecure = process.env.NODE_ENV !== 'production' && provider.issuer.startsWith('http:');
    const config = oidc
      .discovery(new URL(provider.issuer), provider.clientId, provider.clientSecret, undefined, {
        execute: insecure ? [oidc.allowInsecureRequests] : [],
        timeout: 10,
      })
      .catch((error: unknown) => {
        this.discovered.delete(key);
        this.logger.warn(`discovery failed for ${provider.issuer}: ${error instanceof Error ? error.message : String(error)}`);
        throw new BadGatewayException('Could not reach the identity provider');
      });
    this.discovered.set(key, { at: Date.now(), config });
    return config;
  }
}
