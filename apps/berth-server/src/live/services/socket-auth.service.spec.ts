import { describe, expect, it, vi } from 'vitest';
import { SocketAuthService } from './socket-auth.service';

function build(tokenRole: string | null) {
  const apiTokens = {
    resolveForAuth: vi.fn().mockResolvedValue(tokenRole && { userId: 'u', orgId: 'o', role: tokenRole, expiresAt: null }),
  };
  const sessions = { findById: vi.fn().mockResolvedValue(null) };
  const prisma = { user: { findFirst: vi.fn().mockResolvedValue({ role: 'owner' }) } };
  const jwt = { verifyAsync: vi.fn().mockRejectedValue(new Error('not a jwt')) };
  return { service: new SocketAuthService(jwt as never, {} as never, sessions as never, prisma as never, apiTokens as never), apiTokens };
}

describe('SocketAuthService API tokens', () => {
  it('keeps the role the token scope allows, not the owner role behind it', async () => {
    const { service } = build('viewer');
    expect(await service.authenticateCli('brth_abc')).toMatchObject({ role: 'viewer', userId: 'u' });
  });

  it('stops being valid once the token is revoked', async () => {
    const { service, apiTokens } = build('deployer');
    const identity = await service.authenticateCli('brth_abc');
    apiTokens.resolveForAuth.mockResolvedValue(null);
    expect(await service.current(identity!)).toBeNull();
  });

  it('never accepts an API token as the dashboard cookie', async () => {
    const { service } = build('owner');
    expect(await service.authenticate('brth_abc')).toBeNull();
  });
});
