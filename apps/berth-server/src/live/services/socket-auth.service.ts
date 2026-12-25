import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { MemberStatus } from '@prisma/client';
import type { JwtPayload } from '../../common/interfaces';
import { ApiTokensService } from '../../api-tokens/services/api-tokens.service';
import { ApiTokenGenerator } from '../../api-tokens/utils/api-token.util';
import { SessionRepository } from '../../auth/repositories/session.repository';
import { PrismaService } from '../../prisma/prisma.service';
import type { SocketIdentity } from '../interfaces';

/** Sign-in checks for browser sockets, which the HTTP guards never see. */
@Injectable()
export class SocketAuthService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly sessions: SessionRepository,
    private readonly prisma: PrismaService,
    private readonly apiTokens: ApiTokensService,
  ) {}

  /** What the CLI sends: an API token from `berth login`, or a session token. */
  async authenticateCli(token: string): Promise<SocketIdentity | null> {
    if (!ApiTokenGenerator.isApiToken(token)) return this.authenticate(token);
    const resolved = await this.apiTokens.resolveForAuth(token).catch(() => null);
    if (!resolved) return null;
    return this.current({
      userId: resolved.userId,
      orgId: resolved.orgId,
      sessionId: '',
      role: resolved.role,
      expiresAt: resolved.expiresAt?.getTime() ?? Number.MAX_SAFE_INTEGER,
      apiToken: token,
    });
  }

  async authenticate(token: string): Promise<SocketIdentity | null> {
    if (!token) return null;
    try {
      const payload = await this.jwt.verifyAsync<JwtPayload & { exp?: number }>(token, {
        secret: this.config.get<string>('jwtSecret'),
      });
      // Only a finished session counts, never a half-signed-in MFA challenge.
      if (this.config.get<boolean>('requireMfa') === true && payload.mfaVerified !== true) return null;
      if (!payload.sid || (payload.type && payload.type !== 'session')) return null;
      return await this.current({
        userId: payload.sub,
        orgId: payload.orgId,
        sessionId: payload.sid,
        role: payload.role,
        expiresAt: payload.exp ? payload.exp * 1000 : Number.MAX_SAFE_INTEGER,
      });
    } catch {
      return null;
    }
  }

  /**
   * The identity as it stands now, or null once the session is revoked, the
   * token expired or the member removed. The role comes from the database, so
   * a demotion applies to sockets that are already open.
   */
  async current(identity: SocketIdentity): Promise<SocketIdentity | null> {
    if (Date.now() >= identity.expiresAt) return null;
    // A token's role is capped by its scope, so it is read from the token, not the member.
    const capped = identity.apiToken ? await this.apiTokens.resolveForAuth(identity.apiToken) : null;
    if (identity.apiToken && !capped) return null;
    if (!identity.apiToken) {
      const session = await this.sessions.findById(identity.sessionId);
      if (session?.userId !== identity.userId || session.orgId !== identity.orgId) return null;
    }
    const user = await this.prisma.user.findFirst({
      where: { id: identity.userId, orgId: identity.orgId, status: MemberStatus.active },
      select: { role: true },
    });
    return user ? { ...identity, role: capped?.role ?? user.role } : null;
  }
}
