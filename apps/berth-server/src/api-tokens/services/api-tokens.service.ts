import { Injectable, NotFoundException } from '@nestjs/common';
import type { ApiTokenKind, ApiTokenScope } from '@prisma/client';
import { ApiTokenRepository } from '../repositories/api-token.repository';
import { ApiTokenMapper } from '../mappers/api-token.mapper';
import { ApiTokenGenerator } from '../utils/api-token.util';
import { TokenScopeUtil } from '../utils/token-scope.util';
import { CreateApiTokenDto } from '../dto/create-api-token.dto';
import type { AuthenticatedUser } from '../../common/interfaces';
import type {
  ApiTokenDto,
  AuthenticatedApiToken,
  CreatedApiTokenDto,
} from '../interfaces';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class ApiTokensService {
  constructor(private readonly repository: ApiTokenRepository) {}

  async list(user: AuthenticatedUser): Promise<ApiTokenDto[]> {
    const tokens = await this.repository.listForUser(user.orgId, user.id);
    return tokens.map(ApiTokenMapper.toDto);
  }

  async create(
    user: AuthenticatedUser,
    dto: CreateApiTokenDto,
  ): Promise<CreatedApiTokenDto> {
    // Default stays full so existing clients and docs keep working; the UI offers narrower presets.
    return this.issue({
      orgId: user.orgId,
      userId: user.id,
      name: dto.name,
      scope: dto.scope ?? 'full',
      kind: 'personal',
      expiresInDays: dto.expiresInDays,
    });
  }

  /** Mints a token; the plain value is returned once and only its hash is stored. */
  async issue(params: {
    orgId: string;
    userId: string;
    name: string;
    scope: ApiTokenScope;
    kind: ApiTokenKind;
    clientName?: string;
    oauthGrantId?: string;
    expiresInDays?: number | null;
    expiresAt?: Date | null;
  }): Promise<CreatedApiTokenDto> {
    const generated = ApiTokenGenerator.generate();
    const expiresAt =
      params.expiresAt ??
      (params.expiresInDays ? new Date(Date.now() + params.expiresInDays * MS_PER_DAY) : null);

    const token = await this.repository.create({
      orgId: params.orgId,
      userId: params.userId,
      name: params.name,
      tokenHash: generated.tokenHash,
      tokenPrefix: generated.tokenPrefix,
      scope: params.scope,
      kind: params.kind,
      clientName: params.clientName ?? null,
      oauthGrantId: params.oauthGrantId ?? null,
      expiresAt,
    });

    return { ...ApiTokenMapper.toDto(token), token: generated.token };
  }

  deleteForGrant(grantId: string): Promise<void> {
    return this.repository.deleteForGrant(grantId);
  }

  async findGrantIdByTokenHash(hash: string): Promise<string | null> {
    const record = await this.repository.findByHash(hash);
    return record?.oauthGrantId ?? null;
  }

  async remove(user: AuthenticatedUser, id: string): Promise<void> {
    const deleted = await this.repository.delete(user.orgId, user.id, id);
    if (!deleted) throw new NotFoundException('API token not found');
  }

  async resolveForAuth(token: string): Promise<AuthenticatedApiToken | null> {
    const hash = ApiTokenGenerator.hash(token);
    const record = await this.repository.findByHash(hash);
    if (!record) return null;
    if (record.expiresAt && record.expiresAt.getTime() < Date.now()) {
      return null;
    }

    void this.repository.touchLastUsed(record.id);
    return {
      id: record.id,
      orgId: record.orgId,
      userId: record.userId,
      role: TokenScopeUtil.capRole(record.user.role, record.scope),
      scope: record.scope,
      expiresAt: record.expiresAt,
    };
  }
}
