import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Options, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { RateLimit } from 'nestjs-shield';
import type { ApiTokenScope } from '@prisma/client';
import { OAuthService } from '../services/oauth.service';
import { TokenScopeUtil } from '../../api-tokens/utils/token-scope.util';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { SessionOnly } from '../../common/decorators/session-only.decorator';
import { SkipCsrf } from '../../common/decorators/skip-csrf.decorator';
import type { AuthenticatedUser } from '../../common/interfaces';
import type { AuthorizeInfoDto, AuthorizeParams, OAuthGrantDto } from '../interfaces';

/** Browser-based MCP clients call these cross-origin; they carry no cookies, so any origin is safe. */
function openCors(res: Response, methods = 'GET, POST, OPTIONS'): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, MCP-Protocol-Version');
}

function noStore(res: Response): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
}

interface DecisionBody {
  params?: AuthorizeParams;
  scope?: string;
}

@Controller('oauth')
export class OAuthController {
  constructor(private readonly oauth: OAuthService) {}

  @Public()
  @Get(['well-known/oauth-authorization-server', 'well-known/oauth-authorization-server/*splat', 'well-known/openid-configuration'])
  async authorizationServer(@Res({ passthrough: true }) res: Response) {
    openCors(res);
    return this.oauth.authorizationServerMetadata();
  }

  @Public()
  @Get(['well-known/oauth-protected-resource', 'well-known/oauth-protected-resource/*splat'])
  async protectedResource(@Res({ passthrough: true }) res: Response) {
    openCors(res);
    return this.oauth.protectedResourceMetadata();
  }

  @Public()
  @Options(['register', 'token', 'revoke'])
  @HttpCode(204)
  preflight(@Res({ passthrough: true }) res: Response): void {
    openCors(res);
  }

  @Public()
  @SkipCsrf()
  @RateLimit({ limit: 10, ttl: 60_000, keyBy: (req) => `oauth-register:${req.ip ?? ''}` })
  @Post('register')
  @HttpCode(201)
  async register(@Body() body: Record<string, unknown>, @Res({ passthrough: true }) res: Response) {
    openCors(res);
    noStore(res);
    return this.oauth.register(body ?? {});
  }

  @Public()
  @SkipCsrf()
  @RateLimit({ limit: 60, ttl: 60_000, keyBy: (req) => `oauth-token:${req.ip ?? ''}` })
  @Post('token')
  @HttpCode(200)
  async token(@Body() body: Record<string, unknown>, @Res({ passthrough: true }) res: Response) {
    openCors(res);
    noStore(res);
    return this.oauth.token(body ?? {});
  }

  @Public()
  @SkipCsrf()
  @RateLimit({ limit: 30, ttl: 60_000, keyBy: (req) => `oauth-revoke:${req.ip ?? ''}` })
  @Post('revoke')
  @HttpCode(200)
  async revoke(@Body() body: Record<string, unknown>, @Res({ passthrough: true }) res: Response): Promise<Record<string, never>> {
    openCors(res);
    if (typeof body?.token === 'string') await this.oauth.revoke(body.token);
    return {};
  }

  @Get('authorize/info')
  @SessionOnly()
  authorizeInfo(@Query() query: AuthorizeParams): Promise<AuthorizeInfoDto> {
    return this.oauth.authorizeInfo(query);
  }

  @Post('authorize/approve')
  @SessionOnly()
  @HttpCode(200)
  approve(@CurrentUser() user: AuthenticatedUser, @Body() body: DecisionBody): Promise<{ redirectTo: string }> {
    const scope = body?.scope as ApiTokenScope;
    if (!TokenScopeUtil.isScope(scope)) throw new BadRequestException('scope must be read, deploy or full');
    return this.oauth.approve(user, body.params ?? {}, scope);
  }

  @Post('authorize/deny')
  @SessionOnly()
  @HttpCode(200)
  deny(@Body() body: DecisionBody): Promise<{ redirectTo: string }> {
    return this.oauth.deny(body?.params ?? {});
  }

  @Get('grants')
  @SessionOnly()
  grants(@CurrentUser() user: AuthenticatedUser): Promise<OAuthGrantDto[]> {
    return this.oauth.listGrants(user);
  }

  @Delete('grants/:id')
  @SessionOnly()
  @HttpCode(204)
  revokeGrant(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<void> {
    return this.oauth.revokeGrant(user, id);
  }
}
