import { describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';

function build(totpEnabled: boolean) {
  const user = { id: 'u1', orgId: 'o1', email: 'a@b.co', name: 'a', role: 'owner', totpEnabled };
  const users = {
    updatePassword: vi.fn().mockResolvedValue(user),
    revokeTokens: vi.fn(),
  };
  const sessions = { deleteAll: vi.fn(), create: vi.fn().mockResolvedValue({ id: 'sid' }) };
  const resetTokens = {
    findValidByHash: vi.fn().mockResolvedValue({ userId: 'u1' }),
    deleteForUser: vi.fn(),
  };
  const jwt = { signAsync: vi.fn().mockResolvedValue('jwt') };
  const config = { get: () => 'secret' };
  const unused = undefined as never;
  const service = new AuthService(
    users as never, sessions as never, unused, resetTokens as never, jwt as never, config as never, unused, unused,
  );
  return { service, users, sessions };
}

const context = { ip: '', userAgent: '' };

describe('AuthService.resetPassword', () => {
  it('does not sign in an account with two-factor on, so the link alone is not enough', async () => {
    const { service, sessions } = build(true);
    await expect(service.resetPassword('t', 'new-password-1', context)).resolves.toBeNull();
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('signs in an account without two-factor', async () => {
    const { service } = build(false);
    await expect(service.resetPassword('t', 'new-password-1', context)).resolves.not.toBeNull();
  });

  it('revokes sessions, API tokens and app grants', async () => {
    const { service, users, sessions } = build(false);
    await service.resetPassword('t', 'new-password-1', context);
    expect(sessions.deleteAll).toHaveBeenCalledWith('u1');
    expect(users.revokeTokens).toHaveBeenCalledWith('u1');
  });
});
