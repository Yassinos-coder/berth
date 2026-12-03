import { isIP } from 'node:net';
import type { IncomingHttpHeaders } from 'node:http';
import type { ProxyAddresses } from '../interfaces';

export class ClientIpUtil {
  /**
   * The visitor's address. Deployed containers share a network with the panel and
   * can send any header, so each forwarding hop counts only when it comes from
   * the container that is allowed to add it.
   */
  static resolve(peer: string, headers: IncomingHttpHeaders, proxies: ProxyAddresses): string {
    const direct = ClientIpUtil.normalize(peer);
    if (!proxies.ui.includes(direct)) return direct;

    const seenByUi = ClientIpUtil.address(headers['x-real-ip']);
    if (!seenByUi) return direct;
    if (!proxies.edge.includes(seenByUi)) return seenByUi;

    const chain = String(headers['x-forwarded-for'] ?? '').split(',').map((part) => part.trim());
    if (ClientIpUtil.normalize(chain.at(-1) ?? '') !== seenByUi) return seenByUi;
    return ClientIpUtil.address(chain.at(-2)) ?? seenByUi;
  }

  static normalize(address: string): string {
    return address.trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, '');
  }

  private static address(value: string | string[] | undefined): string | null {
    if (typeof value !== 'string') return null;
    const address = ClientIpUtil.normalize(value);
    return isIP(address) ? address : null;
  }
}
