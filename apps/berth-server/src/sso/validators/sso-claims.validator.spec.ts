import { describe, expect, it } from 'vitest';
import { SsoClaimsValidator } from './sso-claims.validator';

const lists = { adminValues: ['DEVELOPER', 'SUPER_ADMIN'], deployerValues: ['ops'], viewerValues: ['staff'] };

describe('SsoClaimsValidator', () => {
  it('reads roles from a string, a comma list or an array', () => {
    const read = (roles: unknown) => SsoClaimsValidator.read({ sub: '1', email: 'A@Example.com', roles }, 'roles')?.roles;
    expect(read('DEVELOPER')).toEqual(['DEVELOPER']);
    expect(read('PATIENT, SUPER_ADMIN')).toEqual(['PATIENT', 'SUPER_ADMIN']);
    expect(read(['ops', 3, ''])).toEqual(['ops']);
    expect(read(undefined)).toEqual([]);
  });

  it('refuses claims without a subject or an email', () => {
    expect(SsoClaimsValidator.read({ email: 'a@example.com' }, 'roles')).toBeNull();
    expect(SsoClaimsValidator.read({ sub: '1' }, 'roles')).toBeNull();
  });

  it('treats only a true boolean as a verified email', () => {
    expect(SsoClaimsValidator.read({ sub: '1', email: 'a@example.com', email_verified: 'true' }, 'roles')?.emailVerified).toBe(false);
  });

  it('grants the highest mapped role, never owner, and nothing when unmapped', () => {
    expect(SsoClaimsValidator.role(['staff', 'DEVELOPER'], lists)).toBe('admin');
    expect(SsoClaimsValidator.role(['ops'], lists)).toBe('deployer');
    expect(SsoClaimsValidator.role(['owner', 'PATIENT'], lists)).toBeNull();
  });

  it('matches the whole domain only', () => {
    expect(SsoClaimsValidator.domainAllowed('a@Example.com', ['example.com'])).toBe(true);
    expect(SsoClaimsValidator.domainAllowed('a@evil-example.com', ['example.com'])).toBe(false);
    expect(SsoClaimsValidator.domainAllowed('a@example.com.evil.io', ['example.com'])).toBe(false);
  });
});
