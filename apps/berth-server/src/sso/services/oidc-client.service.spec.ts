import { UnauthorizedException } from '@nestjs/common';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OidcClientService } from './oidc-client.service';

/** A minimal identity provider, so the checks run against real signatures. */
let server: Server;
let issuer = '';
let privateKey: CryptoKey;
let nextIdToken: () => Promise<string>;

const sign = (claims: Record<string, unknown>, key = privateKey) =>
  new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'k' }).setIssuedAt().setExpirationTime('5m').sign(key);
const idToken = (over: Record<string, unknown>) => sign({ iss: issuer, aud: 'berth', sub: 'u1', email: 'a@acme.test', ...over });

beforeAll(async () => {
  const pair = await generateKeyPair('RS256', { extractable: true });
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k', alg: 'RS256', use: 'sig' };
  server = createServer(async (req, res) => {
    const body =
      req.url === '/.well-known/openid-configuration'
        ? { issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, jwks_uri: `${issuer}/jwks`, response_types_supported: ['code'], id_token_signing_alg_values_supported: ['RS256'], subject_types_supported: ['public'], code_challenge_methods_supported: ['S256'] }
        : req.url === '/jwks'
          ? { keys: [jwk] }
          : { access_token: 'x', token_type: 'bearer', id_token: await nextIdToken() };
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

const credentials = () => ({ issuer, clientId: 'berth', clientSecret: 'secret' });
const redirectUri = 'https://panel.test/sso/callback';

async function roundTrip(service: OidcClientService, token: (nonce: string) => Promise<string>, state?: string) {
  const { url, transaction } = await service.authorizationUrl(credentials(), redirectUri);
  nextIdToken = () => token(transaction.nonce);
  const callback = new URL(`${redirectUri}?code=c&state=${state ?? transaction.state}`);
  return { url: new URL(url), claims: service.exchange(credentials(), callback, { ...transaction, expiresAt: Date.now() + 1000 }) };
}

describe('OidcClientService', () => {
  it('asks for a code with PKCE, state and nonce, and returns the verified claims', async () => {
    const { url, claims } = await roundTrip(new OidcClientService(), (nonce) => idToken({ nonce }));
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')).toBeTruthy();
    expect(url.searchParams.get('nonce')).toBeTruthy();
    await expect(claims).resolves.toMatchObject({ sub: 'u1', email: 'a@acme.test' });
  });

  it.each([
    ['a replayed nonce', () => idToken({ nonce: 'old' })],
    ['a token for another client', (nonce: string) => idToken({ nonce, aud: 'someone-else' })],
    ['another issuer', (nonce: string) => idToken({ nonce, iss: 'https://evil.test' })],
  ])('refuses %s', async (_label, token) => {
    const { claims } = await roundTrip(new OidcClientService(), token);
    await expect(claims).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuses a callback whose state it did not issue', async () => {
    const { claims } = await roundTrip(new OidcClientService(), (nonce) => idToken({ nonce }), 'forged');
    await expect(claims).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts a signed logout token and refuses an ID token or a foreign key', async () => {
    const service = new OidcClientService();
    const events = { 'http://schemas.openid.net/event/backchannel-logout': {} };
    const logout = { iss: issuer, aud: 'berth', sub: 'u1', events };
    await expect(service.logoutSubject(credentials(), await sign(logout))).resolves.toBe('u1');
    await expect(service.logoutSubject(credentials(), await idToken({}))).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.logoutSubject(credentials(), await sign({ ...logout, nonce: 'n' }))).rejects.toBeInstanceOf(UnauthorizedException);
    const foreign = (await generateKeyPair('RS256')).privateKey;
    await expect(service.logoutSubject(credentials(), await sign(logout, foreign))).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
