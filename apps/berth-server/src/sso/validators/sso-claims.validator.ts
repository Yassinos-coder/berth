import type { SsoClaims, SsoRole } from '../interfaces';

interface RoleLists {
  adminValues: string[];
  deployerValues: string[];
  viewerValues: string[];
}

export class SsoClaimsValidator {
  /** Reads the claims Berth uses from a verified ID token; null when a required one is missing. */
  static read(claims: Record<string, unknown>, roleClaim: string): SsoClaims | null {
    const { sub, email, name } = claims;
    if (typeof sub !== 'string' || !sub || typeof email !== 'string' || !email.includes('@')) return null;
    return {
      subject: sub,
      email: email.toLowerCase(),
      emailVerified: claims.email_verified === true,
      name: typeof name === 'string' && name.trim() ? name.trim() : email.split('@')[0],
      roles: SsoClaimsValidator.list(claims[roleClaim]),
    };
  }

  /** The highest Berth role the claims grant. Never owner; null means no access. */
  static role(roles: string[], lists: RoleLists): SsoRole | null {
    const held = new Set(roles);
    if (lists.adminValues.some((value) => held.has(value))) return 'admin';
    if (lists.deployerValues.some((value) => held.has(value))) return 'deployer';
    if (lists.viewerValues.some((value) => held.has(value))) return 'viewer';
    return null;
  }

  static domainAllowed(email: string, domains: string[]): boolean {
    const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
    return domains.some((allowed) => allowed.toLowerCase() === domain);
  }

  /** Providers send one string, a comma-separated string or an array. */
  private static list(value: unknown): string[] {
    const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
    return items.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean);
  }
}
