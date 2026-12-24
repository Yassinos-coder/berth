import type { IncomingHttpHeaders } from 'node:http';

const COOKIE = 'berth_session=';
const PROTOCOL = 'berth.token.';

/** Reads the sign-in token a socket upgrade carries. Never throws on bad input. */
export class SocketCredentialValidator {
  static cookie(headers: IncomingHttpHeaders): string {
    const pair = headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(COOKIE));
    if (!pair) return '';
    try {
      return decodeURIComponent(pair.slice(COOKIE.length));
    } catch {
      return '';
    }
  }

  /** Sent by the CLI. A web page cannot forge it, having no access to the token. */
  static protocol(headers: IncomingHttpHeaders): string {
    const value = headers['sec-websocket-protocol']
      ?.split(',')
      .map((part) => part.trim())
      .find((part) => part.startsWith(PROTOCOL));
    return value ? Buffer.from(value.slice(PROTOCOL.length), 'base64url').toString('utf8') : '';
  }
}
