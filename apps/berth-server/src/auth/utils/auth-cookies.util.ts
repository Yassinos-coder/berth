import type { CookieOptions, Response } from 'express';

export const SESSION_COOKIE = 'berth_session';
export const MFA_COOKIE = 'berth_mfa';
const SESSION_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
/** Shorter for single sign-on, so access removed at the provider ends within the day. */
export const SSO_SESSION_SECONDS = 12 * 60 * 60;
const MFA_MAX_AGE = 5 * 60 * 1000;

export class AuthCookies {
  static setSession(res: Response, token: string, maxAge = SESSION_MAX_AGE): void {
    res.cookie(SESSION_COOKIE, token, AuthCookies.options(maxAge));
  }

  static setMfa(res: Response, token: string): void {
    res.cookie(MFA_COOKIE, token, AuthCookies.options(MFA_MAX_AGE));
  }

  private static options(maxAge: number): CookieOptions {
    return {
      httpOnly: true,
      secure: process.env.BERTH_COOKIE_SECURE === 'true',
      sameSite: 'strict',
      maxAge,
      path: '/',
    };
  }
}
