import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from './jwt-auth.guard';
import { SESSION_ONLY_KEY } from '../decorators/session-only.decorator';

function build(sessionOnly: boolean) {
  const request: Record<string, unknown> = {
    headers: { authorization: 'Bearer brth_abc' },
  };
  const reflector = {
    getAllAndOverride: vi.fn((key: string) => (key === SESSION_ONLY_KEY ? sessionOnly : false)),
  } as unknown as Reflector;
  const apiTokens = {
    resolveForAuth: vi.fn().mockResolvedValue({ id: 't', orgId: 'o', userId: 'u', role: 'viewer', scope: 'read', expiresAt: null }),
  };
  const guard = new JwtAuthGuard(reflector, {} as never, {} as never, apiTokens as never, {} as never);
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => () => undefined,
    getClass: () => class {},
  } as unknown as ExecutionContext;
  return { guard, context, request };
}

describe('JwtAuthGuard with API tokens', () => {
  it('sets the user with the already-capped role', async () => {
    const { guard, context, request } = build(false);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({ id: 'u', orgId: 'o', role: 'viewer' });
  });

  it('refuses a token on a session-only route', async () => {
    const { guard, context } = build(true);
    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });
});

describe('mandatory MFA', () => {
  it.each([false, true])('checks the signed session proof (verified=%s)', async (mfaVerified) => {
    const { context, request } = build(false);
    request.headers = { authorization: 'Bearer session' };
    const guard = new JwtAuthGuard(
      { getAllAndOverride: () => false } as never,
      { verifyAsync: async () => ({ sid: 's', sub: 'u', mfaVerified }) } as never,
      { get: (key: string) => key === 'requireMfa' } as never,
      {} as never,
      { findById: async () => ({ id: 's', lastSeenAt: new Date() }) } as never,
    );
    const check = guard.canActivate(context);
    if (mfaVerified) await expect(check).resolves.toBe(true);
    else await expect(check).rejects.toThrow(/MFA/);
  });
});
