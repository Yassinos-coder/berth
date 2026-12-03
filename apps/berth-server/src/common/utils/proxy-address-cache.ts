import { lookup } from 'node:dns/promises';
import { ClientIpUtil } from './client-ip.util';

const TTL_MS = 5_000;
const TIMEOUT_MS = 1_000;

/**
 * Current addresses of a proxy container. Docker may hand it a new one on every
 * recreate, so the name is resolved again every few seconds. An unknown name
 * resolves to no address, which means nothing is trusted.
 */
export class ProxyAddressCache {
  private cached: { addresses: Promise<string[]>; expiresAt: number } | null = null;

  constructor(
    private readonly host: string,
    private readonly resolveHost: (host: string) => Promise<string[]> = ProxyAddressCache.dnsLookup,
    private readonly now: () => number = Date.now,
  ) {}

  addresses(): Promise<string[]> {
    if (!this.host) return Promise.resolve([]);
    if (this.cached && this.cached.expiresAt > this.now()) return this.cached.addresses;
    const addresses = this.resolveHost(this.host).then(
      (found) => found.map((address) => ClientIpUtil.normalize(address)),
      () => [],
    );
    this.cached = { addresses, expiresAt: this.now() + TTL_MS };
    return addresses;
  }

  private static dnsLookup(host: string): Promise<string[]> {
    const found = lookup(host, { all: true }).then((records) => records.map((record) => record.address));
    const timeout = new Promise<string[]>((resolve) => setTimeout(resolve, TIMEOUT_MS, []).unref());
    return Promise.race([found, timeout]);
  }
}
