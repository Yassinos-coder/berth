import { createHmac, timingSafeEqual } from 'node:crypto';

export const INTERNAL_CALL_HEADER = 'x-berth-internal';
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * The remote MCP endpoint serves each tool call by calling this server's own API on loopback.
 * That inner hop would otherwise be rate-limited under 127.0.0.1 for every MCP user at once, so it
 * carries a header only this process can compute. The outer /mcp request is rate-limited per client.
 */
export class InternalCallUtil {
  static headerValue(secret: string): string {
    return createHmac('sha256', secret).update('berth-internal-loopback').digest('hex');
  }

  static isInternal(
    request: { headers: Record<string, unknown>; socket?: { remoteAddress?: string } },
    secret: string,
  ): boolean {
    if (!secret || !LOOPBACK.has(request.socket?.remoteAddress ?? '')) return false;
    const presented = request.headers[INTERNAL_CALL_HEADER];
    if (typeof presented !== 'string') return false;
    const expected = Buffer.from(this.headerValue(secret));
    const actual = Buffer.from(presented);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }
}
