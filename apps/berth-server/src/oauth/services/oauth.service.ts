import { BadRequestException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { ApiTokenScope } from '@prisma/client';
import { ApiTokensService } from '../../api-tokens/services/api-tokens.service';
import { ApiTokenGenerator } from '../../api-tokens/utils/api-token.util';
import { TokenScopeUtil } from '../../api-tokens/utils/token-scope.util';
import { OAuthRepository } from '../repositories/oauth.repository';
import { PkceUtil } from '../utils/pkce.util';
import { RedirectUriUtil } from '../utils/redirect-uri.util';
import type { AuthenticatedUser } from '../../common/interfaces';
import type {
  AuthorizeInfoDto,
  AuthorizeParams,
  OAuthGrantDto,
  ParsedAuthorize,
  TokenResponse,
} from '../interfaces';

const CODE_TTL_MS = 60_000;
const ACCESS_TTL_SECONDS = 3600;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const STALE_GRANT_MS = 24 * 60 * 60 * 1000;
const MAX_NAME = 80;
const MAX_REDIRECTS = 5;
const REFRESH_PREFIX = 'brtr_';
const SCOPE_VALUES = ['read', 'deploy', 'full'];

function oauthError(error: string, description: string, status = 400): HttpException {
  return new HttpException({ error, error_description: description }, status);
}

@Injectable()
export class OAuthService {
  constructor(
    private readonly repository: OAuthRepository,
    private readonly apiTokens: ApiTokensService,
  ) {}

  async issuer(): Promise<string> {
    const domain = await this.repository.panelDomain();
    if (!domain) {
      throw new ServiceUnavailableException(
        'Remote MCP needs a verified HTTPS domain for the panel. Set one under Settings > Networking.',
      );
    }
    return `https://${domain}`;
  }

  async resourceUrl(): Promise<string> {
    return `${await this.issuer()}/api/mcp`;
  }

  async authorizationServerMetadata(): Promise<Record<string, unknown>> {
    const issuer = await this.issuer();
    return {
      issuer,
      authorization_endpoint: `${issuer}/oauth/authorize`,
      token_endpoint: `${issuer}/api/oauth/token`,
      registration_endpoint: `${issuer}/api/oauth/register`,
      revocation_endpoint: `${issuer}/api/oauth/revoke`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      scopes_supported: SCOPE_VALUES,
    };
  }

  async protectedResourceMetadata(): Promise<Record<string, unknown>> {
    const issuer = await this.issuer();
    return {
      resource: `${issuer}/api/mcp`,
      authorization_servers: [issuer],
      scopes_supported: SCOPE_VALUES,
      bearer_methods_supported: ['header'],
      resource_name: 'Berth',
    };
  }

  /** `WWW-Authenticate` value that points an unauthenticated MCP client at the metadata. */
  async challenge(): Promise<string> {
    const issuer = await this.issuer();
    return `Bearer resource_metadata="${issuer}/.well-known/oauth-protected-resource/api/mcp"`;
  }

  async register(body: Record<string, unknown>) {
    const name = typeof body.client_name === 'string' ? body.client_name.trim().slice(0, MAX_NAME) : '';
    const uris = body.redirect_uris;
    if (!Array.isArray(uris) || uris.length === 0 || uris.length > MAX_REDIRECTS) {
      throw oauthError('invalid_redirect_uri', `Provide between 1 and ${MAX_REDIRECTS} redirect_uris`);
    }
    if (!uris.every((uri) => typeof uri === 'string' && RedirectUriUtil.isAcceptableForRegistration(uri))) {
      throw oauthError('invalid_redirect_uri', 'redirect_uris must be https, loopback http, or an app scheme');
    }
    if (body.token_endpoint_auth_method && body.token_endpoint_auth_method !== 'none') {
      throw oauthError('invalid_client_metadata', 'Only public clients (token_endpoint_auth_method "none") are supported');
    }

    const clientId = `bc_${randomBytes(16).toString('base64url')}`;
    const client = await this.repository.createClient(clientId, name || 'MCP client', uris as string[]);
    if (!client) throw oauthError('temporarily_unavailable', 'Client registration is full', 503);

    return {
      client_id: client.id,
      client_name: client.name,
      redirect_uris: client.redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
    };
  }

  /** Problems here must NOT redirect: the redirect target is not trusted until the client and URI check out. */
  async parseAuthorize(params: AuthorizeParams): Promise<ParsedAuthorize> {
    const client = params.client_id ? await this.repository.findClient(params.client_id) : null;
    if (!client) throw new NotFoundException('Unknown client');
    if (!params.redirect_uri || !RedirectUriUtil.matches(client.redirectUris, params.redirect_uri)) {
      throw new BadRequestException('redirect_uri does not match the registered one');
    }
    if (params.response_type !== 'code') throw new BadRequestException('response_type must be "code"');
    if (params.code_challenge_method !== 'S256') throw new BadRequestException('PKCE with S256 is required');
    if (!params.code_challenge || !PkceUtil.isValidChallenge(params.code_challenge)) {
      throw new BadRequestException('code_challenge is missing or malformed');
    }
    if (params.resource && params.resource !== (await this.resourceUrl())) {
      throw new BadRequestException('resource does not match this server');
    }

    return {
      clientId: client.id,
      clientName: client.name,
      redirectUri: params.redirect_uri,
      codeChallenge: params.code_challenge,
      state: params.state?.slice(0, 512),
      requestedScope: this.requestedScope(params.scope),
      resource: params.resource,
    };
  }

  async authorizeInfo(params: AuthorizeParams): Promise<AuthorizeInfoDto> {
    const parsed = await this.parseAuthorize(params);
    const target = new URL(parsed.redirectUri);
    return {
      clientName: parsed.clientName,
      redirectHost: target.host || target.protocol,
      requestedScope: parsed.requestedScope,
    };
  }

  async approve(
    user: AuthenticatedUser,
    params: AuthorizeParams,
    scope: ApiTokenScope,
  ): Promise<{ redirectTo: string }> {
    const parsed = await this.parseAuthorize(params);
    void this.repository.deleteStaleGrants(new Date(Date.now() - STALE_GRANT_MS)).catch(() => undefined);

    const code = randomBytes(32).toString('base64url');
    await this.repository.createGrant({
      clientId: parsed.clientId,
      orgId: user.orgId,
      userId: user.id,
      scope,
      resource: parsed.resource,
      redirectUri: parsed.redirectUri,
      codeHash: ApiTokenGenerator.hash(code),
      codeChallenge: parsed.codeChallenge,
      codeExpiresAt: new Date(Date.now() + CODE_TTL_MS),
    });
    return { redirectTo: this.redirect(parsed, { code }) };
  }

  async deny(params: AuthorizeParams): Promise<{ redirectTo: string }> {
    const parsed = await this.parseAuthorize(params);
    return { redirectTo: this.redirect(parsed, { error: 'access_denied' }) };
  }

  async token(body: Record<string, unknown>): Promise<TokenResponse> {
    const grantType = String(body.grant_type ?? '');
    if (grantType === 'authorization_code') return this.exchangeCode(body);
    if (grantType === 'refresh_token') return this.refresh(body);
    throw oauthError('unsupported_grant_type', 'Use authorization_code or refresh_token');
  }

  async revoke(token: string): Promise<void> {
    const hash = ApiTokenGenerator.hash(token);
    const byRefresh = await this.repository.findGrantByRefreshHash(hash);
    if (byRefresh) return this.repository.deleteGrant(byRefresh.id);
    const resolved = await this.apiTokens.findGrantIdByTokenHash(hash);
    if (resolved) await this.repository.deleteGrant(resolved);
  }

  async listGrants(user: AuthenticatedUser): Promise<OAuthGrantDto[]> {
    const grants = await this.repository.listGrants(user.id);
    return grants.map((grant) => ({
      id: grant.id,
      clientName: grant.client.name,
      scope: grant.scope,
      createdAt: grant.createdAt.toISOString(),
      lastUsedAt: grant.lastUsedAt?.toISOString() ?? null,
    }));
  }

  async revokeGrant(user: AuthenticatedUser, id: string): Promise<void> {
    if (!(await this.repository.deleteUserGrant(user.id, id))) throw new NotFoundException('Connected app not found');
  }

  private async exchangeCode(body: Record<string, unknown>): Promise<TokenResponse> {
    const code = String(body.code ?? '');
    const verifier = String(body.code_verifier ?? '');
    const grant = code ? await this.repository.findGrantByCodeHash(ApiTokenGenerator.hash(code)) : null;
    if (!grant || !grant.codeHash || !grant.codeChallenge || !grant.codeExpiresAt) {
      throw oauthError('invalid_grant', 'The authorization code is invalid or already used');
    }
    if (!(await this.repository.consumeCode(grant.id, grant.codeHash))) {
      throw oauthError('invalid_grant', 'The authorization code is invalid or already used');
    }

    // Past this point the code is burned: any mismatch also discards the grant.
    const valid =
      grant.codeExpiresAt.getTime() > Date.now() &&
      body.client_id === grant.clientId &&
      body.redirect_uri === grant.redirectUri &&
      PkceUtil.verify(verifier, grant.codeChallenge) &&
      (body.resource === undefined || body.resource === grant.resource);
    if (!valid) {
      await this.repository.deleteGrant(grant.id);
      throw oauthError('invalid_grant', 'The authorization code could not be redeemed');
    }

    const refreshToken = this.newRefreshToken();
    const rotated = await this.repository.rotateRefresh(grant.id, null, {
      refreshHash: ApiTokenGenerator.hash(refreshToken),
      refreshExpiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    });
    if (!rotated) throw oauthError('invalid_grant', 'The authorization code is invalid or already used');
    return this.mint(grant, refreshToken);
  }

  private async refresh(body: Record<string, unknown>): Promise<TokenResponse> {
    const presented = String(body.refresh_token ?? '');
    if (!presented.startsWith(REFRESH_PREFIX)) throw oauthError('invalid_grant', 'The refresh token is invalid');
    const hash = ApiTokenGenerator.hash(presented);

    const grant = await this.repository.findGrantByRefreshHash(hash);
    if (!grant) {
      // A rotated-out token coming back means two parties hold it: kill the grant.
      const replayed = await this.repository.findGrantByPreviousRefreshHash(hash);
      if (replayed) await this.repository.deleteGrant(replayed.id);
      throw oauthError('invalid_grant', 'The refresh token is invalid');
    }
    if (body.client_id !== grant.clientId || !grant.refreshExpiresAt || grant.refreshExpiresAt.getTime() < Date.now()) {
      if (grant.refreshExpiresAt && grant.refreshExpiresAt.getTime() < Date.now()) await this.repository.deleteGrant(grant.id);
      throw oauthError('invalid_grant', 'The refresh token is invalid');
    }

    const next = this.newRefreshToken();
    const rotated = await this.repository.rotateRefresh(grant.id, hash, {
      refreshHash: ApiTokenGenerator.hash(next),
      refreshExpiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    });
    if (!rotated) throw oauthError('invalid_grant', 'The refresh token is invalid');
    return this.mint(grant, next);
  }

  private async mint(
    grant: { id: string; orgId: string; userId: string; scope: ApiTokenScope; client: { name: string } },
    refreshToken: string,
  ): Promise<TokenResponse> {
    await this.apiTokens.deleteForGrant(grant.id);
    const access = await this.apiTokens.issue({
      orgId: grant.orgId,
      userId: grant.userId,
      name: grant.client.name,
      scope: grant.scope,
      kind: 'oauth',
      clientName: grant.client.name,
      oauthGrantId: grant.id,
      expiresAt: new Date(Date.now() + ACCESS_TTL_SECONDS * 1000),
    });
    return {
      access_token: access.token,
      token_type: 'Bearer',
      expires_in: ACCESS_TTL_SECONDS,
      refresh_token: refreshToken,
      scope: grant.scope,
    };
  }

  private requestedScope(scope?: string): ApiTokenScope {
    const asked = (scope ?? '').split(/\s+/).find((value) => TokenScopeUtil.isScope(value));
    return TokenScopeUtil.isScope(asked) ? asked : 'deploy';
  }

  private newRefreshToken(): string {
    return `${REFRESH_PREFIX}${randomBytes(32).toString('base64url')}`;
  }

  private redirect(parsed: ParsedAuthorize, extra: Record<string, string>): string {
    const url = new URL(parsed.redirectUri);
    for (const [key, value] of Object.entries(extra)) url.searchParams.set(key, value);
    if (parsed.state) url.searchParams.set('state', parsed.state);
    return url.toString();
  }
}

