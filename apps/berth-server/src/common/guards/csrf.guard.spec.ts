import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { CsrfGuard } from './csrf.guard';

function contextFor(method: string, url: string, headers: Record<string, string> = {}): ExecutionContext {
  const request = { method, url, originalUrl: url, headers };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => () => undefined,
    getClass: () => class {},
  } as unknown as ExecutionContext;
}

describe('CsrfGuard', () => {
  const guard = new CsrfGuard(new Reflector());

  it('lets safe methods through without the client header', () => {
    expect(guard.canActivate(contextFor('GET', '/api/services'))).toBe(true);
  });

  it('rejects a mutation without the client header', () => {
    expect(() => guard.canActivate(contextFor('POST', '/api/services'))).toThrow(ForbiddenException);
  });

  it('accepts a mutation with the client header', () => {
    expect(guard.canActivate(contextFor('POST', '/api/services', { 'x-berth-client': '1' }))).toBe(true);
  });

  it('accepts a shield dashboard mutation that sends the dashboard header', () => {
    const context = contextFor('POST', '/api/shield/admin/login', { 'x-shield-admin': '1' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('rejects a shield dashboard mutation without any CSRF header', () => {
    expect(() => guard.canActivate(contextFor('POST', '/api/shield/admin/login'))).toThrow(ForbiddenException);
  });

  it('does not accept the dashboard header outside the dashboard', () => {
    const context = contextFor('POST', '/api/services', { 'x-shield-admin': '1' });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});
