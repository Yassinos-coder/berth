import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { RateLimit } from 'nestjs-shield';
import { ConnectService } from '../services/connect.service';
import {
  ApproveConnectDto,
  ConnectCodeDto,
  PollConnectDto,
  StartConnectDto,
} from '../dto/connect.dto';
import { Public } from '../../common/decorators/public.decorator';
import { SessionOnly } from '../../common/decorators/session-only.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces';
import type {
  ConnectPollDto,
  ConnectRequestInfoDto,
  ConnectStartDto,
} from '../interfaces';

@Controller('connect')
export class ConnectController {
  constructor(private readonly connectService: ConnectService) {}

  @Get('request')
  @SessionOnly()
  describe(@Query('code') code = ''): Promise<ConnectRequestInfoDto> {
    return this.connectService.describe(code);
  }

  @Public()
  @RateLimit({ limit: 10, ttl: 60_000, keyBy: (req) => `connect-start:${req.ip ?? ''}` })
  @Post('start')
  start(@Body() dto: StartConnectDto): Promise<ConnectStartDto> {
    return this.connectService.start(dto);
  }

  @Public()
  // One poll every two seconds is the contract; the headroom covers a few clients behind one IP.
  @RateLimit({ limit: 90, ttl: 60_000, keyBy: (req) => `connect-poll:${req.ip ?? ''}` })
  @Post('poll')
  @HttpCode(200)
  poll(@Body() dto: PollConnectDto): Promise<ConnectPollDto> {
    return this.connectService.poll(dto.deviceSecret);
  }

  @Post('approve')
  @SessionOnly()
  @HttpCode(204)
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ApproveConnectDto,
  ): Promise<void> {
    return this.connectService.approve(user, dto);
  }

  @Post('deny')
  @SessionOnly()
  @HttpCode(204)
  deny(@Body() dto: ConnectCodeDto): Promise<void> {
    return this.connectService.deny(dto.code);
  }
}
