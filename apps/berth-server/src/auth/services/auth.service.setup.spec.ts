import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';

function build(setupKey: string) {
  const users = { count: vi.fn().mockResolvedValue(0), createOwnerWithOrg: vi.fn() };
  const config = { get: (name: string) => ({ setupKey, nodeEnv: 'production' })[name] };
  const unused = undefined as never;
  const service = new AuthService(
    users as never, unused, unused, unused, unused, config as never, unused, unused,
  );
  return { service, users };
}

describe('AuthService first-run setup', () => {
  it('tells the dashboard a setup key is needed', async () => {
    const { service } = build('7f3a-91c2-d84e-0b6f');
    await expect(service.setupState()).resolves.toMatchObject({ needsSetup: true, setupKeyRequired: true });
  });

  it('creates no owner without the right setup key', async () => {
    const { service, users } = build('7f3a-91c2-d84e-0b6f');
    const attempt = service.register(
      { name: 'Eve', email: 'eve@example.com', password: 'long-enough-password', setupKey: 'nope' },
      { ip: '', userAgent: '' },
    );
    await expect(attempt).rejects.toBeInstanceOf(ForbiddenException);
    expect(users.createOwnerWithOrg).not.toHaveBeenCalled();
  });
});
