import { verify } from 'jsonwebtoken';
import type { AnyRequest } from 'nestjs-shield';
import type { JwtPayload, MfaChallengePayload } from '../interfaces';
import { InternalCallUtil } from './internal-call.util';

const SESSION_COOKIE = 'berth_session';
const UNKNOWN_ADDRESS = '0.0.0.0';
// Writes that try a password, code or token. Signing in must not lift the limit on them.
const CREDENTIAL_ROUTE = /^\/api\/(?:auth\/(?:login|register|accept-invite|forgot-password|reset-password|totp)|oauth\/|connect\/)/;

/**
 * Decides who nestjs-shield counts a request against.
 *
 * Signed-in users are keyed by user id and exempt from rate limits: the
 * dashboard polls the API many times a minute per open tab, and counting that
 * against an IP would get the owner auto-banned from their own panel. Writes
 * to credential routes are the exception and always count against the IP.
 * Everyone else is keyed by IP. Only the JWT signature and expiry are checked
 * here (the shield needs a synchronous answer); revocation is still enforced
 * by JwtAuthGuard on every request.
 */
export class ShieldClientKey {
  static resolve(req: AnyRequest, jwtSecret: string): string {
    if (InternalCallUtil.isInternal(req, jwtSecret)) return 'internal:mcp';
    const userId = ShieldClientKey.isCredentialWrite(req) ? null : ShieldClientKey.signedInUserId(req, jwtSecret);
    if (userId) return `user:${userId}`;
    return req.ip || req.socket?.remoteAddress || UNKNOWN_ADDRESS;
  }

  static isSignedIn(req: AnyRequest, jwtSecret: string): boolean {
    if (InternalCallUtil.isInternal(req, jwtSecret)) return true;
    if (ShieldClientKey.isCredentialWrite(req)) return false;
    return ShieldClientKey.signedInUserId(req, jwtSecret) !== null;
  }

  private static isCredentialWrite(req: AnyRequest): boolean {
    const { method, originalUrl, url } = req as { method?: string; originalUrl?: string; url?: string };
    if (method === 'GET' || method === 'HEAD') return false;
    return CREDENTIAL_ROUTE.test(originalUrl ?? url ?? '');
  }

  private static signedInUserId(req: AnyRequest, jwtSecret: string): string | null {
    const token = ShieldClientKey.extractToken(req);
    if (!token) return null;

    let payload: JwtPayload | MfaChallengePayload;
    try {
      payload = verify(token, jwtSecret) as JwtPayload | MfaChallengePayload;
    } catch {
      return null;
    }
    if (payload.type === 'mfa_challenge') return null;
    if (!payload.sid || !payload.sub) return null;
    return payload.sub;
  }

  private static extractToken(req: AnyRequest): string | null {
    const cookies = req.cookies as Record<string, string> | undefined;
    const cookieToken = cookies?.[SESSION_COOKIE];
    if (cookieToken) return cookieToken;

    const header = req.headers.authorization;
    if (typeof header !== 'string') return null;
    const [scheme, token] = header.split(' ');
    return scheme === 'Bearer' && token ? token : null;
  }
}
