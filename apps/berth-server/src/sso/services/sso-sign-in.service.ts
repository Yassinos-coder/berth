import { ForbiddenException, Injectable } from '@nestjs/common';
import { ActivityKind, MemberStatus, Role, SsoProvider, User } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { ActivityService } from '../../activity/activity.service';
import { SessionRepository } from '../../auth/repositories/session.repository';
import { IdentityWithUser, SsoRepository } from '../repositories/sso.repository';
import { SsoClaimsValidator } from '../validators/sso-claims.validator';
import type { SsoClaims, SsoRole } from '../interfaces';

const NO_ACCESS = 'Your account has no access to this panel. Ask its owner.';

/** Decides which Berth account a verified identity signs in to, and with what role. */
@Injectable()
export class SsoSignInService {
  constructor(
    private readonly repository: SsoRepository,
    private readonly sessions: SessionRepository,
    private readonly activity: ActivityService,
  ) {}

  async resolve(provider: SsoProvider, claims: SsoClaims): Promise<User> {
    const identity = await this.repository.findIdentity(provider.id, claims.subject);
    const role = SsoClaimsValidator.role(claims.roles, provider);
    if (identity) return this.returning(identity, role);

    // An unverified or outside address must never claim an account.
    if (!claims.emailVerified || !SsoClaimsValidator.domainAllowed(claims.email, provider.allowedDomains)) {
      throw new ForbiddenException(NO_ACCESS);
    }
    const existing = await this.repository.findUserByEmail(claims.email);
    if (existing) return this.linkExisting(provider, claims, existing, role);
    return this.provision(provider, claims, role);
  }

  private async returning(identity: IdentityWithUser, role: SsoRole | null): Promise<User> {
    const { user } = identity;
    this.assertUsable(user, role);
    await this.repository.touch(identity.id);
    if (!identity.managed || !role || role === user.role) return user;

    // A session token carries the role it was issued with.
    await this.sessions.deleteAll(user.id);
    return this.repository.updateUser(user.id, { role });
  }

  private async linkExisting(provider: SsoProvider, claims: SsoClaims, user: User, role: SsoRole | null): Promise<User> {
    if (user.orgId !== provider.orgId) throw new ForbiddenException(NO_ACCESS);
    this.assertUsable(user, role);
    await this.repository.link({ providerId: provider.id, userId: user.id, subject: claims.subject, managed: false });
    await this.record(provider.orgId, user, `${claims.email} linked to ${provider.name}`);
    if (user.status !== MemberStatus.invited) return user;
    return this.repository.updateUser(user.id, { status: MemberStatus.active });
  }

  private async provision(provider: SsoProvider, claims: SsoClaims, role: SsoRole | null): Promise<User> {
    if (!provider.autoProvision || !role) throw new ForbiddenException(NO_ACCESS);
    const user = await this.repository.createUser({
      orgId: provider.orgId,
      email: claims.email,
      name: claims.name,
      role,
      // Nobody knows this password: the account signs in through the provider.
      passwordHash: await argon2.hash(randomBytes(32).toString('hex')),
    });
    await this.repository.link({ providerId: provider.id, userId: user.id, subject: claims.subject, managed: true });
    await this.record(provider.orgId, user, `${claims.email} joined through ${provider.name}`);
    return user;
  }

  /** The owner is never locked out by a role claim; everyone else needs one that grants access. */
  private assertUsable(user: User, role: SsoRole | null): void {
    if (user.status === MemberStatus.suspended) throw new ForbiddenException(NO_ACCESS);
    if (user.role !== Role.owner && !role) throw new ForbiddenException(NO_ACCESS);
  }

  private record(orgId: string, user: User, title: string): Promise<unknown> {
    return this.activity.record(orgId, { kind: ActivityKind.member, title, detail: `Role: ${user.role}`, actor: user.id });
  }
}
