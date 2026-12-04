import { Body, Controller, Get, HttpCode, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Role } from '@prisma/client';
import { SystemService } from '../services/system.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../common/interfaces';
import type { SystemVersionDto } from '../interfaces';
import { UpdateResourceSettingsDto } from '../dto/update-resource-settings.dto';
import { UpdatePanelDomainDto } from '../dto/update-panel-domain.dto';
import { PanelHttpService } from '../services/panel-http.service';
import { Public } from '../../common/decorators/public.decorator';
import type { PanelHttpSettings } from '../interfaces/panel-http-settings.interface';

@Controller('system')
export class SystemController {
  constructor(private readonly systemService: SystemService, private readonly panelHttp: PanelHttpService) {}

  @Public()
  @Get('panel-http-access')
  @HttpCode(204)
  panelAccess(@Req() request: Request): Promise<void> {
    return this.panelHttp.authorize(request.socket.remoteAddress ?? '', request.headers);
  }

  @Public()
  @Get('panel-https-proof')
  panelProof(@Query('challenge') challenge: string): { proof: string } {
    return this.panelHttp.proof(challenge ?? '');
  }

  @Get('panel-http-settings')
  panelHttpSettings(@CurrentUser() user: AuthenticatedUser): Promise<PanelHttpSettings> {
    return this.panelHttp.get(user.orgId);
  }

  @Roles(Role.owner, Role.admin)
  @Patch('panel-http-settings')
  updatePanelHttpSettings(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateResourceSettingsDto): Promise<PanelHttpSettings> {
    return this.panelHttp.update(user.orgId, dto.enabled);
  }

  @Get('version')
  version(): Promise<SystemVersionDto> {
    return this.systemService.getVersion();
  }

  @Get('resource-settings')
  resourceSettings(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ enabled: boolean }> {
    return this.systemService.getResourceSettings(user.orgId);
  }

  @Roles(Role.owner, Role.admin)
  @Patch('resource-settings')
  updateResourceSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateResourceSettingsDto,
  ): Promise<{ enabled: boolean }> {
    return this.systemService.updateResourceSettings(user.orgId, dto.enabled);
  }

  @Get('panel-domain')
  panelDomain(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ domain: string }> {
    return this.systemService.getPanelDomain(user.orgId);
  }

  @Roles(Role.owner, Role.admin)
  @Patch('panel-domain')
  updatePanelDomain(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdatePanelDomainDto,
  ): Promise<{ domain: string }> {
    return this.systemService.updatePanelDomain(user.orgId, dto.domain);
  }

  @Roles(Role.owner, Role.admin)
  @Post('update')
  @HttpCode(202)
  update(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ started: boolean }> {
    return this.systemService.triggerUpdate(user.orgId);
  }
}
