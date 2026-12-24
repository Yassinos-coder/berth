import { Body, Controller, Delete, Get, Header, HttpCode, Post, Put, Req, Res } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CookieOptions, Request, Response } from 'express';
import { SlowDown } from 'nestjs-shield';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { SessionOnly } from '../../common/decorators/session-only.decorator';
import { SkipCsrf } from '../../common/decorators/skip-csrf.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthCookies, SSO_SESSION_SECONDS } from '../../auth/utils/auth-cookies.util';
import { SsoService, TRANSACTION_TTL_MS } from '../services/sso.service';
import { SsoCallbackDto, SsoLogoutDto, SsoStartDto } from '../dto/sso-flow.dto';
import { SaveSsoConfigDto } from '../dto/save-sso-config.dto';
import type { AuthenticatedUser } from '../../common/interfaces';
import type { AuthUserDto } from '../../auth/interfaces';
import type { SsoPublicInfo, SsoSettingsDto } from '../interfaces';

const TRANSACTION_COOKIE = 'berth_sso';
const SLOW_DOWN = { delayAfter: 10, delayMs: 250, maxDelayMs: 2_000 };

@Controller('auth/sso')
export class SsoController {
  constructor(private readonly sso: SsoService) {}

  @Public()
  @Get()
  publicInfo(): Promise<SsoPublicInfo> {
    return this.sso.publicInfo();
  }

  @SessionOnly()
  @Roles(Role.owner)
  @Get('config')
  settings(@CurrentUser() user: AuthenticatedUser): Promise<SsoSettingsDto> {
    return this.sso.settings(user.orgId);
  }

  @Public()
  @SlowDown(SLOW_DOWN)
  @Post('start')
  @HttpCode(200)
  async start(@Body() dto: SsoStartDto, @Res({ passthrough: true }) res: Response): Promise<{ url: string }> {
    const { url, cookie } = await this.sso.start(dto.issuer);
    res.cookie(TRANSACTION_COOKIE, cookie, this.transactionCookie());
    return { url };
  }

  @Public()
  @SlowDown(SLOW_DOWN)
  @Post('callback')
  @HttpCode(200)
  async callback(
    @Body() dto: SsoCallbackDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: AuthUserDto } | { mfaRequired: true }> {
    const cookie = (req as Request & { cookies?: Record<string, string> }).cookies?.[TRANSACTION_COOKIE];
    // One attempt per transaction, whatever happens next.
    res.clearCookie(TRANSACTION_COOKIE, { path: '/' });
    const result = await this.sso.callback(dto.query, cookie, {
      userAgent: req.headers['user-agent'] ?? '',
      ip: req.ip ?? req.socket.remoteAddress ?? '',
    });
    if (result.mfaRequired) {
      AuthCookies.setMfa(res, result.mfaToken);
      return { mfaRequired: true };
    }
    AuthCookies.setSession(res, result.token, SSO_SESSION_SECONDS * 1000);
    return { user: result.user };
  }

  /** Called server to server by the provider: the signed logout token is the authentication. */
  @Public()
  @SkipCsrf()
  @Header('Cache-Control', 'no-store')
  @Post('backchannel-logout')
  @HttpCode(200)
  async backchannelLogout(@Body() dto: SsoLogoutDto): Promise<void> {
    await this.sso.backchannelLogout(dto.logout_token);
  }

  @SessionOnly()
  @Roles(Role.owner)
  @Put('config')
  save(@CurrentUser() user: AuthenticatedUser, @Body() dto: SaveSsoConfigDto): Promise<SsoSettingsDto> {
    return this.sso.save(user.orgId, dto);
  }

  @SessionOnly()
  @Roles(Role.owner)
  @Delete('config')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.sso.remove(user.orgId);
  }

  private transactionCookie(): CookieOptions {
    return {
      httpOnly: true,
      secure: process.env.BERTH_COOKIE_SECURE === 'true',
      // Only ever read by the panel's own page, after the provider has redirected to it.
      sameSite: 'strict',
      maxAge: TRANSACTION_TTL_MS,
      path: '/',
    };
  }
}
