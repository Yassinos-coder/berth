import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SsoProvider } from '@prisma/client';
import { SecretCipher } from '../../common/crypto/secret-cipher.service';
import { AuthService } from '../../auth/services/auth.service';
import { SessionRepository } from '../../auth/repositories/session.repository';
import { SsoRepository } from '../repositories/sso.repository';
import { OidcClientService, OidcProviderCredentials } from './oidc-client.service';
import { SsoSignInService } from './sso-sign-in.service';
import { SsoClaimsValidator } from '../validators/sso-claims.validator';
import type { SaveSsoConfigDto } from '../dto/save-sso-config.dto';
import type { SessionContext } from '../../auth/interfaces';
import type { SsoCallbackResult, SsoEndpoints, SsoPublicInfo, SsoSettingsDto, SsoTransaction } from '../interfaces';

export const TRANSACTION_TTL_MS = 10 * 60 * 1000;

@Injectable()
export class SsoService {
  constructor(
    private readonly repository: SsoRepository,
    private readonly client: OidcClientService,
    private readonly signIn: SsoSignInService,
    private readonly auth: AuthService,
    private readonly sessions: SessionRepository,
    private readonly cipher: SecretCipher,
    private readonly config: ConfigService,
  ) {}

  async publicInfo(): Promise<SsoPublicInfo> {
    const provider = await this.repository.findEnabled();
    return { enabled: Boolean(provider), name: provider?.name ?? null };
  }

  async settings(orgId: string): Promise<SsoSettingsDto> {
    const provider = await this.repository.findByOrg(orgId);
    return {
      config: provider
        ? {
            name: provider.name,
            issuer: provider.issuer,
            clientId: provider.clientId,
            enabled: provider.enabled,
            roleClaim: provider.roleClaim,
            adminValues: provider.adminValues,
            deployerValues: provider.deployerValues,
            viewerValues: provider.viewerValues,
            allowedDomains: provider.allowedDomains,
            autoProvision: provider.autoProvision,
          }
        : null,
      endpoints: await this.endpoints(orgId),
    };
  }

  /** `issuer` is set when the sign-in was started from the provider's own app. */
  async start(issuer: string | undefined): Promise<{ url: string; cookie: string }> {
    const provider = await this.enabledProvider();
    if (issuer && issuer !== provider.issuer) throw new BadRequestException('Unknown identity provider');
    const { redirectUri } = await this.endpoints(provider.orgId);
    const { url, transaction } = await this.client.authorizationUrl(this.credentials(provider), redirectUri);
    const cookie = this.cipher.encrypt(JSON.stringify({ ...transaction, expiresAt: Date.now() + TRANSACTION_TTL_MS }));
    return { url, cookie };
  }

  async callback(query: string, cookie: string | undefined, context: SessionContext): Promise<SsoCallbackResult> {
    const transaction = this.readTransaction(cookie);
    const provider = await this.enabledProvider();
    const { redirectUri } = await this.endpoints(provider.orgId);
    const callbackUrl = new URL(redirectUri);
    callbackUrl.search = query;

    const raw = await this.client.exchange(this.credentials(provider), callbackUrl, transaction);
    const claims = SsoClaimsValidator.read(raw, provider.roleClaim);
    if (!claims) throw new UnauthorizedException('The identity provider sent no email address');
    const user = await this.signIn.resolve(provider, claims);
    return this.auth.completeExternalSignIn(user, context);
  }

  async backchannelLogout(logoutToken: string): Promise<void> {
    const provider = await this.enabledProvider();
    const subject = await this.client.logoutSubject(this.credentials(provider), logoutToken);
    const identity = await this.repository.findIdentity(provider.id, subject);
    if (identity) await this.sessions.deleteAll(identity.userId);
  }

  async save(orgId: string, dto: SaveSsoConfigDto): Promise<SsoSettingsDto> {
    const current = await this.repository.findByOrg(orgId);
    const clientSecretEncrypted = dto.clientSecret ? this.cipher.encrypt(dto.clientSecret) : current?.clientSecretEncrypted;
    if (!clientSecretEncrypted) throw new BadRequestException('Enter the client secret');
    if (process.env.NODE_ENV === 'production' && !dto.issuer.startsWith('https://')) {
      throw new BadRequestException('The issuer must use https');
    }
    // Sending a stored secret to a new issuer would hand it to whoever runs that address.
    if (current && current.issuer !== dto.issuer && !dto.clientSecret) {
      throw new BadRequestException('Enter the client secret again for the new issuer');
    }

    const { clientSecret: _secret, ...fields } = dto;
    const saved = await this.repository.upsert(orgId, { ...fields, clientSecretEncrypted });
    if (current && current.issuer !== saved.issuer) await this.repository.forgetIdentities(saved.id);
    return this.settings(orgId);
  }

  async remove(orgId: string): Promise<void> {
    if (!(await this.repository.findByOrg(orgId))) throw new NotFoundException('Single sign-on is not set up');
    await this.repository.delete(orgId);
  }

  private async enabledProvider(): Promise<SsoProvider> {
    const provider = await this.repository.findEnabled();
    if (!provider) throw new NotFoundException('Single sign-on is not set up');
    return provider;
  }

  private credentials(provider: SsoProvider): OidcProviderCredentials {
    return { issuer: provider.issuer, clientId: provider.clientId, clientSecret: this.cipher.decrypt(provider.clientSecretEncrypted) };
  }

  /** Built from the configured panel domain, never from the request's Host header. */
  private async endpoints(orgId: string): Promise<SsoEndpoints> {
    const domain = await this.repository.panelDomain(orgId);
    const origin = domain ? `https://${domain}` : (this.config.get<string>('corsOrigin') ?? '').replace(/\/$/, '');
    return {
      redirectUri: `${origin}/sso/callback`,
      initiateLoginUri: `${origin}/sso/start`,
      backchannelLogoutUri: `${origin}/api/auth/sso/backchannel-logout`,
    };
  }

  private readTransaction(cookie: string | undefined): SsoTransaction {
    const expired = new UnauthorizedException('The sign-in took too long. Start again.');
    if (!cookie || !this.cipher.isEncrypted(cookie)) throw expired;
    let transaction: SsoTransaction;
    try {
      transaction = JSON.parse(this.cipher.decrypt(cookie)) as SsoTransaction;
    } catch {
      throw expired;
    }
    if (transaction.expiresAt < Date.now()) throw expired;
    return transaction;
  }
}
