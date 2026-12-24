import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { PanelHttpRepository } from '../repositories/panel-http.repository';
import type { PanelHttpSettings } from '../interfaces/panel-http-settings.interface';
import { ProxyAddressCache } from '../../common/utils/proxy-address-cache';
import { ClientIpUtil } from '../../common/utils/client-ip.util';
import { PanelHttpsProofValidator } from '../validators/panel-https-proof.validator';

@Injectable()
export class PanelHttpService {
  private readonly ui: ProxyAddressCache;
  private readonly edge: ProxyAddressCache;

  constructor(private readonly repository: PanelHttpRepository, private readonly config: ConfigService) {
    this.ui = new ProxyAddressCache(config.get<string>('uiProxyHost') ?? '');
    this.edge = new ProxyAddressCache(config.get<string>('edgeProxyHost') ?? '');
  }

  async get(orgId: string): Promise<PanelHttpSettings> {
    const organization = await this.repository.get(orgId);
    return { enabled: organization.panelHttpEnabled, domain: organization.panelDomain ?? '' };
  }

  /** The UI proxy overwrites these headers; trust both network hops, never a visitor's assertion. */
  async authorize(peer: string, headers: IncomingHttpHeaders): Promise<void> {
    if (!(await this.ui.addresses()).includes(ClientIpUtil.normalize(peer))) {
      throw new ForbiddenException('Untrusted panel proxy');
    }
    const organization = await this.repository.getLocal();
    if (!organization || organization.panelHttpEnabled) return;
    const edgePeer = headers['x-berth-ui-peer'];
    if (typeof edgePeer === 'string'
      && (await this.edge.addresses()).includes(ClientIpUtil.normalize(edgePeer))
      && headers['x-berth-forwarded-proto'] === 'https'
      && await this.servedHere(organization, headers['x-berth-forwarded-host'])) return;
    throw new ForbiddenException('Panel requires HTTPS');
  }

  /** The panel's own domain, or a status page's: the edge limits what the latter can reach. */
  private async servedHere(organization: { id: string; panelDomain: string | null }, host: string | string[] | undefined): Promise<boolean> {
    if (typeof host !== 'string' || !host) return false;
    return host === organization.panelDomain || this.repository.isStatusDomain(organization.id, host);
  }

  /** A nonce-bound proof lets the TLS check identify this panel without sending credentials. */
  proof(challenge: string): { proof: string } {
    PanelHttpsProofValidator.validateChallenge(challenge);
    return { proof: createHmac('sha256', this.config.getOrThrow<string>('masterKey')).update(`panel-https:${challenge}`).digest('hex') };
  }

  async update(orgId: string, enabled: boolean): Promise<PanelHttpSettings> {
    const organization = await this.repository.get(orgId);
    if (!enabled) {
      if (!organization.panelDomain) throw new BadRequestException('Configure a panel domain before disabling HTTP');
      await this.verifyHttps(organization.panelDomain);
    }
    const updated = await this.repository.update(orgId, enabled, organization.panelDomain);
    return { enabled: updated.panelHttpEnabled, domain: updated.panelDomain ?? '' };
  }

  private async verifyHttps(domain: string): Promise<void> {
    const challenge = randomBytes(32).toString('hex');
    try {
      const response = await fetch(`https://${domain}/api/system/panel-https-proof?challenge=${challenge}`, {
        redirect: 'error', signal: AbortSignal.timeout(5000),
      });
      if (response.ok && await this.matchesProof(response, JSON.stringify(this.proof(challenge)))) return;
    } catch {
      // Keep HTTP available on DNS, certificate, timeout or network failure.
    }
    throw new BadRequestException('HTTPS could not be verified. Open the panel HTTPS domain and try again.');
  }

  private async matchesProof(response: Response, expected: string): Promise<boolean> {
    const reader = response.body?.getReader();
    if (!reader) return false;
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) return Buffer.concat(chunks).toString('utf8') === expected;
        size += chunk.value.byteLength;
        if (size > 1024) {
          await reader.cancel();
          return false;
        }
        chunks.push(chunk.value);
      }
    } finally {
      reader.releaseLock();
    }
  }
}
