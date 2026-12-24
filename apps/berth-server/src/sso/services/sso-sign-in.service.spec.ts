import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { SsoSignInService } from './sso-sign-in.service';

const provider = {
  id: 'p', orgId: 'org', name: 'Acme', autoProvision: true, allowedDomains: ['acme.test'],
  adminValues: ['DEVELOPER'], deployerValues: [], viewerValues: ['staff'],
} as never;
const claims = (over = {}) => ({ subject: 's', email: 'dev@acme.test', emailVerified: true, name: 'Dev', roles: ['DEVELOPER'], ...over });
const user = (over = {}) => ({ id: 'u', orgId: 'org', role: 'viewer', status: 'active', ...over });

function build({ identity = null as unknown, existing = null as unknown } = {}) {
  const repository = {
    findIdentity: vi.fn().mockResolvedValue(identity),
    findUserByEmail: vi.fn().mockResolvedValue(existing),
    createUser: vi.fn().mockImplementation(async (data) => ({ id: 'new', status: 'active', ...data })),
    updateUser: vi.fn().mockImplementation(async (id, data) => ({ ...user({ id }), ...data })),
    link: vi.fn(),
    touch: vi.fn(),
  };
  const sessions = { deleteAll: vi.fn() };
  const service = new SsoSignInService(repository as never, sessions as never, { record: vi.fn() } as never);
  return { service, repository, sessions };
}

describe('SsoSignInService', () => {
  it('creates a managed account with the mapped role on first sign-in', async () => {
    const { service, repository } = build();
    await expect(service.resolve(provider, claims())).resolves.toMatchObject({ role: 'admin', orgId: 'org' });
    expect(repository.link).toHaveBeenCalledWith(expect.objectContaining({ managed: true, subject: 's' }));
  });

  it.each([
    ['an unverified email', { emailVerified: false }],
    ['another domain', { email: 'dev@evil.test' }],
    ['no mapped role', { roles: ['PATIENT'] }],
  ])('refuses a new identity with %s', async (_label, over) => {
    const { service, repository } = build();
    await expect(service.resolve(provider, claims(over))).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.createUser).not.toHaveBeenCalled();
    expect(repository.link).not.toHaveBeenCalled();
  });

  it('never claims an account from another organization', async () => {
    const { service } = build({ existing: user({ orgId: 'other' }) });
    await expect(service.resolve(provider, claims())).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('keeps the local role of an existing account it links', async () => {
    const { service, repository } = build({ existing: user({ role: 'owner' }) });
    await expect(service.resolve(provider, claims({ roles: [] }))).resolves.toMatchObject({ role: 'owner' });
    expect(repository.link).toHaveBeenCalledWith(expect.objectContaining({ managed: false }));
    expect(repository.updateUser).not.toHaveBeenCalled();
  });

  it('moves a managed account to its new role and ends its old sessions', async () => {
    const { service, sessions } = build({ identity: { id: 'i', managed: true, user: user({ role: 'admin' }) } });
    await expect(service.resolve(provider, claims({ roles: ['staff'] }))).resolves.toMatchObject({ role: 'viewer' });
    expect(sessions.deleteAll).toHaveBeenCalledWith('u');
  });

  it('refuses an account whose role was taken away or that is suspended', async () => {
    const gone = build({ identity: { id: 'i', managed: true, user: user() } });
    await expect(gone.service.resolve(provider, claims({ roles: [] }))).rejects.toBeInstanceOf(ForbiddenException);
    const suspended = build({ identity: { id: 'i', managed: true, user: user({ status: 'suspended' }) } });
    await expect(suspended.service.resolve(provider, claims())).rejects.toBeInstanceOf(ForbiddenException);
  });
});
