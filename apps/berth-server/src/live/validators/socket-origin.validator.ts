import type { IncomingHttpHeaders } from 'node:http';

/**
 * Stops other sites from opening a socket with the visitor's cookie. SameSite
 * does not: apps deployed on sibling subdomains or other ports of the panel's
 * host count as the same site.
 */
export class SocketOriginValidator {
  static allowed(headers: IncomingHttpHeaders, configuredOrigin: string): boolean {
    const origin = headers.origin;
    if (typeof origin !== 'string' || !origin) return false;
    if (origin === configuredOrigin) return true;
    // The UI proxy passes the address the browser used, port included.
    const forwarded = headers['x-berth-origin-host'];
    const expected = typeof forwarded === 'string' && forwarded ? forwarded : headers.host;
    if (!expected) return false;
    try {
      const url = new URL(origin);
      return url.host === new URL(`${url.protocol}//${expected}`).host;
    } catch {
      return false;
    }
  }
}
