import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../common/interfaces';
import { ConfigStacksService, type ConfigStackSyncDto } from '../services/config-stacks.service';
import {
  CreateConfigStackDto,
  DetectConfigQueryDto,
  PreviewConfigDto,
  SyncConfigStackDto,
} from '../dto/config.dto';
import type { ConfigDetectionDto, ConfigStackDto } from '../interfaces';

@Controller('config')
export class ConfigController {
  constructor(private readonly stacks: ConfigStacksService) {}

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Get('detect')
  detect(@CurrentUser() user: AuthenticatedUser, @Query() query: DetectConfigQueryDto): Promise<ConfigDetectionDto> {
    return this.stacks.detect(user.orgId, query);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Post('preview')
  @HttpCode(200)
  preview(@Body() dto: PreviewConfigDto): ConfigDetectionDto {
    return this.stacks.preview(dto);
  }

  @Get('stacks/:id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<ConfigStackDto> {
    return this.stacks.get(user.orgId, id);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Post('stacks')
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateConfigStackDto): Promise<ConfigStackDto> {
    return this.stacks.create(user, dto);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Post('stacks/:id/sync')
  @HttpCode(200)
  sync(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: SyncConfigStackDto,
  ): Promise<ConfigStackSyncDto> {
    return this.stacks.resync(user, id, dto);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Delete('stacks/:id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<void> {
    return this.stacks.remove(user.orgId, id);
  }
}
