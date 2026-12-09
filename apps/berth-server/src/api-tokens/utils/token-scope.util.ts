import type { ApiTokenScope, Role } from '@prisma/client';

const ROLE_RANK: Record<Role, number> = { viewer: 0, deployer: 1, admin: 2, owner: 3 };
const SCOPE_CEILING: Record<ApiTokenScope, Role | null> = {
  read: 'viewer',
  deploy: 'deployer',
  full: null,
};

export class TokenScopeUtil {
  /**
   * A token acts with the lower of its owner's role and its scope ceiling, so the
   * existing RolesGuard enforces scopes without a second permission system.
   */
  static capRole(role: Role, scope: ApiTokenScope): Role {
    const ceiling = SCOPE_CEILING[scope];
    if (!ceiling) return role;
    return ROLE_RANK[ceiling] < ROLE_RANK[role] ? ceiling : role;
  }

  static isScope(value: unknown): value is ApiTokenScope {
    return value === 'read' || value === 'deploy' || value === 'full';
  }
}
