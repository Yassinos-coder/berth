import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ClientIpUtil } from '../utils/client-ip.util';
import { ProxyAddressCache } from '../utils/proxy-address-cache';

/**
 * Replaces `req.ip` with the visitor's address, so rate limits, auto-ban,
 * sessions and the audit log all see the same one instead of the proxy's.
 */
export function clientIpMiddleware(ui: ProxyAddressCache, edge: ProxyAddressCache): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    void Promise.all([ui.addresses(), edge.addresses()]).then(([uiAddresses, edgeAddresses]) => {
      const ip = ClientIpUtil.resolve(req.socket.remoteAddress ?? '', req.headers, {
        ui: uiAddresses,
        edge: edgeAddresses,
      });
      Object.defineProperty(req, 'ip', { value: ip, configurable: true, enumerable: true });
      next();
    }, next);
  };
}
