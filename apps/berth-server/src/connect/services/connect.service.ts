import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ApiTokensService } from '../../api-tokens/services/api-tokens.service';
import { ApiTokenGenerator } from '../../api-tokens/utils/api-token.util';
import { ConnectRequestRepository } from '../repositories/connect-request.repository';
import { ConnectCodeUtil } from '../utils/connect-code.util';
import type { ApproveConnectDto, StartConnectDto } from '../dto/connect.dto';
import type { AuthenticatedUser } from '../../common/interfaces';
import type {
  ConnectPollDto,
  ConnectRequestInfoDto,
  ConnectStartDto,
} from '../interfaces';

const TTL_MS = 10 * 60 * 1000;
const POLL_INTERVAL_SECONDS = 2;
const CLEANUP_AFTER_MS = 24 * 60 * 60 * 1000;
const DEFAULT_TOKEN_DAYS = 90;

@Injectable()
export class ConnectService {
  constructor(
    private readonly repository: ConnectRequestRepository,
    private readonly apiTokens: ApiTokensService,
  ) {}

  async start(dto: StartConnectDto): Promise<ConnectStartDto> {
    void this.repository.deleteExpiredBefore(new Date(Date.now() - CLEANUP_AFTER_MS)).catch(() => undefined);

    const userCode = ConnectCodeUtil.generateUserCode();
    const deviceSecret = ConnectCodeUtil.generateDeviceSecret();
    await this.repository.create({
      userCodeHash: ApiTokenGenerator.hash(userCode),
      deviceSecretHash: ApiTokenGenerator.hash(deviceSecret),
      clientName: dto.client.trim(),
      requestedScope: dto.scope ?? 'deploy',
      expiresAt: new Date(Date.now() + TTL_MS),
    });

    return {
      deviceSecret,
      userCode,
      verifyPath: `/connect?code=${userCode}`,
      expiresIn: TTL_MS / 1000,
      interval: POLL_INTERVAL_SECONDS,
    };
  }

  async describe(code: string): Promise<ConnectRequestInfoDto> {
    const request = await this.findPending(code);
    return {
      clientName: request.clientName,
      requestedScope: request.requestedScope,
      expiresAt: request.expiresAt.toISOString(),
    };
  }

  async approve(user: AuthenticatedUser, dto: ApproveConnectDto): Promise<void> {
    const request = await this.findPending(dto.code);
    const approved = await this.repository.approve(request.id, {
      orgId: user.orgId,
      userId: user.id,
      scope: dto.scope,
      days: dto.expiresInDays ?? DEFAULT_TOKEN_DAYS,
    });
    if (!approved) throw new BadRequestException('This login request is no longer pending');
  }

  async deny(code: string): Promise<void> {
    const request = await this.findPending(code);
    await this.repository.deny(request.id);
  }

  async poll(deviceSecret: string): Promise<ConnectPollDto> {
    const request = await this.repository.findByDeviceSecretHash(ApiTokenGenerator.hash(deviceSecret));
    if (!request) return { status: 'expired' };
    if (request.status === 'denied') return { status: 'denied' };
    if (request.status === 'consumed') return { status: 'expired' };
    if (request.status === 'pending') {
      return request.expiresAt.getTime() < Date.now() ? { status: 'expired' } : { status: 'pending' };
    }

    if (!request.userId || !request.orgId || !request.grantedScope) return { status: 'expired' };
    // Only one poll gets to mint the token; a replay sees "expired".
    if (!(await this.repository.consume(request.id))) return { status: 'expired' };

    const created = await this.apiTokens.issue({
      orgId: request.orgId,
      userId: request.userId,
      name: request.clientName,
      scope: request.grantedScope,
      kind: 'connect',
      clientName: request.clientName,
      expiresInDays: request.grantedDays,
    });
    return { status: 'approved', token: created.token, scope: request.grantedScope };
  }

  private async findPending(code: string) {
    const normalized = ConnectCodeUtil.normalizeUserCode(code);
    const request = normalized
      ? await this.repository.findByUserCodeHash(ApiTokenGenerator.hash(normalized))
      : null;
    if (!request || request.status !== 'pending' || request.expiresAt.getTime() < Date.now()) {
      throw new NotFoundException('Login request not found or expired');
    }
    return request;
  }
}
