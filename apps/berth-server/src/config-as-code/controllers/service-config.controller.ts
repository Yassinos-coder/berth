import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../common/interfaces';
import { ServiceConfigService } from '../services/service-config.service';
import { LinkConfigDto, RevertConfigDto } from '../dto/config.dto';
import type { ConfigExportDto, ServiceConfigStatusDto } from '../interfaces';

@Controller('services/:id/config')
export class ServiceConfigController {
  constructor(private readonly serviceConfig: ServiceConfigService) {}

  @Get()
  status(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<ServiceConfigStatusDto> {
    return this.serviceConfig.status(user.orgId, id);
  }

  // Deployer and up: the export holds plain variable values.
  @Roles(Role.owner, Role.admin, Role.deployer)
  @Get('export')
  export(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<ConfigExportDto> {
    return this.serviceConfig.export(user.orgId, id);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Post('link')
  link(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: LinkConfigDto,
  ): Promise<ServiceConfigStatusDto> {
    return this.serviceConfig.link(user, id, dto.path);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Post('revert')
  @HttpCode(200)
  revert(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RevertConfigDto,
  ): Promise<ServiceConfigStatusDto> {
    return this.serviceConfig.revert(user, id, dto.paths);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Delete()
  @HttpCode(204)
  unlink(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<void> {
    return this.serviceConfig.unlink(user, id);
  }
}
