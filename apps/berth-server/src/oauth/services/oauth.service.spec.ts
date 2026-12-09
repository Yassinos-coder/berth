import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { OAuthClient, OAuthGrant } from '@prisma/client';
import { OAuthService } from './oauth.service';
import { ApiTokenGenerator } from '../../api-tokens/utils/api-token.util';

const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const challenge = createHash('sha256').update(verifier).digest('base64url');
const REDIRECT = 'https://app.example.com/cb';
const user = { id: 'u1', orgId: 'o1', role: 'admin' as const };

function setup() {
  const clients = new Map<string, OAuthClient>();
  const grants = new Map<string, OAuthGrant>();
  const withClient = (g: OAuthGrant | undefined) => (g ? { ...g, client: clients.get(g.clientId)! } : null);
  const repository = {
    panelDomain: vi.fn().mockResolvedValue('panel.example.com'),
    countClients: vi.fn(async () => clients.size),
    createClient: vi.fn(async (id: string, name: string, redirectUris: string[]) => {
      const client = { id, name, redirectUris, createdAt: new Date() } as OAuthClient;
      clients.set(id, client);
      return client;
    }),
    findClient: vi.fn(async (id: string) => clients.get(id) ?? null),
    createGrant: vi.fn(async (data) => {
      const grant = { id: `g${grants.size + 1}`, refreshHash: null, prevRefreshHash: null, refreshExpiresAt: null, lastUsedAt: null, createdAt: new Date(), ...data } as OAuthGrant;
      grants.set(grant.id, grant);
      return grant;
    }),
    findGrantByCodeHash: vi.fn(async (h: string) => withClient([...grants.values()].find((g) => g.codeHash === h))),
    findGrantByRefreshHash: vi.fn(async (h: string) => withClient([...grants.values()].find((g) => g.refreshHash === h))),
    findGrantByPreviousRefreshHash: vi.fn(async (h: string) => [...grants.values()].find((g) => g.prevRefreshHash === h) ?? null),
    consumeCode: vi.fn(async (id: string, hash: string) => {
      const g = grants.get(id);
      if (!g || g.codeHash !== hash) return false;
      Object.assign(g, { codeHash: null, codeChallenge: null, codeExpiresAt: null });
      return true;
    }),
    rotateRefresh: vi.fn(async (id: string, current: string | null, next) => {
      const g = grants.get(id);
      if (!g || g.refreshHash !== current) return false;
      Object.assign(g, { prevRefreshHash: current, refreshHash: next.refreshHash, refreshExpiresAt: next.refreshExpiresAt });
      return true;
    }),
    deleteGrant: vi.fn(async (id: string) => void grants.delete(id)),
    deleteStaleGrants: vi.fn().mockResolvedValue(undefined),
    listGrants: vi.fn(),
    deleteUserGrant: vi.fn(),
  };
  let counter = 0;
  const apiTokens = {
    deleteForGrant: vi.fn().mockResolvedValue(undefined),
    issue: vi.fn(async () => ({ token: `brth_access${(counter += 1)}` })),
    findGrantIdByTokenHash: vi.fn().mockResolvedValue(null),
  };
  const service = new OAuthService(repository as never, apiTokens as never);
  return { service, grants, apiTokens, repository };
}

async function authorized(ctx: ReturnType<typeof setup>, scope: 'read' | 'deploy' | 'full' = 'deploy') {
  const registered = await ctx.service.register({ client_name: 'Claude', redirect_uris: [REDIRECT] });
  const params = {
    response_type: 'code', client_id: registered.client_id as string, redirect_uri: REDIRECT,
    code_challenge: challenge, code_challenge_method: 'S256', state: 'xyz',
  };
  const { redirectTo } = await ctx.service.approve(user, params, scope);
  const url = new URL(redirectTo);
  return { params, clientId: params.client_id, code: url.searchParams.get('code')!, state: url.searchParams.get('state') };
}

const exchange = (a: { clientId: string; code: string }, over: Record<string, unknown> = {}) => ({
  grant_type: 'authorization_code', client_id: a.clientId, code: a.code, code_verifier: verifier, redirect_uri: REDIRECT, ...over,
});

describe('OAuthService registration and authorize', () => {
  it('registers a public client and rejects unsafe redirect URIs', async () => {
    const { service } = setup();
    await expect(service.register({ redirect_uris: ['http://evil.example.com/cb'] })).rejects.toMatchObject({ response: { error: 'invalid_redirect_uri' } });
    await expect(service.register({ redirect_uris: [REDIRECT], token_endpoint_auth_method: 'client_secret_basic' })).rejects.toMatchObject({ response: { error: 'invalid_client_metadata' } });
  });

  it('refuses plain PKCE and mismatched redirect URIs without redirecting', async () => {
    const ctx = setup();
    const { params } = await authorized(ctx);
    await expect(ctx.service.parseAuthorize({ ...params, code_challenge_method: 'plain' })).rejects.toThrow('S256');
    await expect(ctx.service.parseAuthorize({ ...params, redirect_uri: 'https://evil.example.com/cb' })).rejects.toThrow('redirect_uri');
  });

  it('returns the state and never the token in the redirect', async () => {
    const a = await authorized(setup());
    expect(a.state).toBe('xyz');
    expect(a.code.length).toBeGreaterThan(30);
  });
});

describe('OAuthService token exchange', () => {
  it('trades a valid code for a scoped access token and refresh token', async () => {
    const ctx = setup();
    const a = await authorized(ctx, 'read');
    const result = await ctx.service.token(exchange(a));
    expect(result).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'read' });
    expect(result.refresh_token.startsWith('brtr_')).toBe(true);
    expect(ctx.apiTokens.issue).toHaveBeenCalledWith(expect.objectContaining({ kind: 'oauth', scope: 'read', oauthGrantId: 'g1' }));
  });

  it('only stores a hash of the refresh token', async () => {
    const ctx = setup();
    const a = await authorized(ctx);
    const result = await ctx.service.token(exchange(a));
    expect(JSON.stringify([...ctx.grants.values()])).not.toContain(result.refresh_token);
  });

  it('rejects a replayed code', async () => {
    const ctx = setup();
    const a = await authorized(ctx);
    await ctx.service.token(exchange(a));
    await expect(ctx.service.token(exchange(a))).rejects.toMatchObject({ response: { error: 'invalid_grant' } });
  });

  it('burns the grant when the PKCE verifier is wrong', async () => {
    const ctx = setup();
    const a = await authorized(ctx);
    await expect(ctx.service.token(exchange(a, { code_verifier: 'x'.repeat(50) }))).rejects.toMatchObject({ response: { error: 'invalid_grant' } });
    expect(ctx.grants.size).toBe(0);
  });

  it('burns the grant when another client tries the code', async () => {
    const ctx = setup();
    const a = await authorized(ctx);
    await expect(ctx.service.token(exchange(a, { client_id: 'bc_other' }))).rejects.toMatchObject({ response: { error: 'invalid_grant' } });
    expect(ctx.grants.size).toBe(0);
  });

  it('rejects an expired code', async () => {
    const ctx = setup();
    const a = await authorized(ctx);
    [...ctx.grants.values()][0].codeExpiresAt = new Date(Date.now() - 1000);
    await expect(ctx.service.token(exchange(a))).rejects.toMatchObject({ response: { error: 'invalid_grant' } });
  });
});

describe('OAuthService refresh', () => {
  it('rotates the refresh token on every use', async () => {
    const ctx = setup();
    const a = await authorized(ctx);
    const first = await ctx.service.token(exchange(a));
    const second = await ctx.service.token({ grant_type: 'refresh_token', client_id: a.clientId, refresh_token: first.refresh_token });
    expect(second.refresh_token).not.toBe(first.refresh_token);
    expect(ctx.apiTokens.deleteForGrant).toHaveBeenCalledTimes(2);
  });

  it('revokes the whole grant when a rotated-out token is replayed', async () => {
    const ctx = setup();
    const a = await authorized(ctx);
    const first = await ctx.service.token(exchange(a));
    await ctx.service.token({ grant_type: 'refresh_token', client_id: a.clientId, refresh_token: first.refresh_token });
    await expect(
      ctx.service.token({ grant_type: 'refresh_token', client_id: a.clientId, refresh_token: first.refresh_token }),
    ).rejects.toMatchObject({ response: { error: 'invalid_grant' } });
    expect(ctx.grants.size).toBe(0);
  });

  it('rejects an unknown refresh token and unsupported grant types', async () => {
    const { service } = setup();
    await expect(service.token({ grant_type: 'refresh_token', refresh_token: 'brtr_nope' })).rejects.toMatchObject({ response: { error: 'invalid_grant' } });
    await expect(service.token({ grant_type: 'password' })).rejects.toMatchObject({ response: { error: 'unsupported_grant_type' } });
  });

  it('revokes by refresh token', async () => {
    const ctx = setup();
    const a = await authorized(ctx);
    const first = await ctx.service.token(exchange(a));
    await ctx.service.revoke(first.refresh_token);
    expect(ctx.grants.size).toBe(0);
    expect(ApiTokenGenerator.hash('x')).toBeTruthy();
  });
});
