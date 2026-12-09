const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
// Schemes that would run code or leak local files if a browser were sent to them.
const FORBIDDEN_SCHEMES = new Set(['javascript:', 'data:', 'file:', 'vbscript:', 'blob:', 'about:']);
const MAX_URI_LENGTH = 2048;

export class RedirectUriUtil {
  /** https, loopback http, or a native-app custom scheme (e.g. cursor://). Never plain http to a real host. */
  static isAcceptableForRegistration(uri: string): boolean {
    if (uri.length > MAX_URI_LENGTH) return false;
    let parsed: URL;
    try {
      parsed = new URL(uri);
    } catch {
      return false;
    }
    if (parsed.hash) return false;
    if (parsed.username || parsed.password) return false;
    if (FORBIDDEN_SCHEMES.has(parsed.protocol)) return false;
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:') return LOOPBACK_HOSTS.has(parsed.hostname === '::1' ? '[::1]' : parsed.hostname);
    return parsed.protocol.endsWith(':') && parsed.protocol.length > 2;
  }

  /** Exact match, except that a loopback client may use any port (RFC 8252 section 7.3). */
  static matches(registered: string[], requested: string): boolean {
    return registered.some((candidate) => {
      if (candidate === requested) return true;
      try {
        const a = new URL(candidate);
        const b = new URL(requested);
        const loopback = a.protocol === 'http:' && b.protocol === 'http:' && LOOPBACK_HOSTS.has(a.hostname) && a.hostname === b.hostname;
        return loopback && a.pathname === b.pathname && a.search === b.search;
      } catch {
        return false;
      }
    });
  }
}
