import { sign } from 'jsonwebtoken';
import type { AnyRequest } from 'nestjs-shield';
import { describe, expect, it } from 'vitest';
import { ShieldClientKey } from './shield-client-key.util';

const SECRET = 'test-secret';

function request(options: { cookie?: string; bearer?: string; ip?: string } = {}): AnyRequest {
  return {
    ip: options.ip ?? '203.0.113.7',
    headers: options.bearer ? { authorization: `Bearer ${options.bearer}` } : {},
    cookies: options.cookie ? { berth_session: options.cookie } : {},
  };
}

const session = (overrides: Record<string, unknown> = {}) =>
  sign({ sub: 'user-1', orgId: 'org-1', role: 'owner', type: 'session', sid: 'sid-1', ...overrides }, SECRET, {
    expiresIn: '1h',
  });

describe('ShieldClientKey', () => {
  it('keys anonymous traffic by IP', () => {
    expect(ShieldClientKey.resolve(request(), SECRET)).toBe('203.0.113.7');
    expect(ShieldClientKey.isSignedIn(request(), SECRET)).toBe(false);
  });

  it('keys a valid session cookie by user, not by IP', () => {
    const req = request({ cookie: session() });
    expect(ShieldClientKey.resolve(req, SECRET)).toBe('user:user-1');
    expect(ShieldClientKey.isSignedIn(req, SECRET)).toBe(true);
  });

  it('accepts a session JWT sent as a bearer token', () => {
    expect(ShieldClientKey.isSignedIn(request({ bearer: session() }), SECRET)).toBe(true);
  });

  it('treats a token signed with another secret as anonymous', () => {
    const forged = sign({ sub: 'user-1', type: 'session', sid: 'sid-1' }, 'attacker-secret');
    expect(ShieldClientKey.resolve(request({ cookie: forged }), SECRET)).toBe('203.0.113.7');
  });

  it('treats an expired session as anonymous', () => {
    const expired = sign(
      { sub: 'user-1', type: 'session', sid: 'sid-1', exp: Math.floor(Date.now() / 1000) - 60 },
      SECRET,
    );
    expect(ShieldClientKey.isSignedIn(request({ cookie: expired }), SECRET)).toBe(false);
  });

  it('treats a pending MFA challenge as anonymous, so MFA guessing stays limited', () => {
    const challenge = sign({ sub: 'user-1', type: 'mfa_challenge' }, SECRET, { expiresIn: '5m' });
    expect(ShieldClientKey.isSignedIn(request({ cookie: challenge }), SECRET)).toBe(false);
  });

  it('treats a token without a session id as anonymous', () => {
    expect(ShieldClientKey.isSignedIn(request({ cookie: session({ sid: undefined }) }), SECRET)).toBe(false);
  });

  it('treats garbage as anonymous', () => {
    expect(ShieldClientKey.isSignedIn(request({ cookie: 'not-a-jwt', bearer: 'berth_pat_x' }), SECRET)).toBe(false);
  });

  it('falls back to the socket address when no IP was resolved', () => {
    const req: AnyRequest = { headers: {}, socket: { remoteAddress: '198.51.100.2' } };
    expect(ShieldClientKey.resolve(req, SECRET)).toBe('198.51.100.2');
  });
});

describe('ShieldClientKey on credential routes', () => {
  const credential = (originalUrl: string, method = 'POST'): AnyRequest => ({
    ...request({ cookie: session() }),
    method,
    originalUrl,
  });

  // Otherwise any viewer account could guess the owner's password without a limit.
  it.each(['/api/auth/login', '/api/auth/login/verify-mfa', '/api/auth/reset-password', '/api/oauth/token', '/api/connect/start'])(
    'counts a signed-in caller against their IP on %s',
    (url) => {
      expect(ShieldClientKey.isSignedIn(credential(url), SECRET)).toBe(false);
      expect(ShieldClientKey.resolve(credential(url), SECRET)).toBe('203.0.113.7');
    },
  );

  it('keeps dashboard reads and writes exempt', () => {
    expect(ShieldClientKey.isSignedIn(credential('/api/auth/me', 'GET'), SECRET)).toBe(true);
    expect(ShieldClientKey.isSignedIn(credential('/api/services/x/deploy'), SECRET)).toBe(true);
  });
});
