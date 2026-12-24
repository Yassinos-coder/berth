import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { Role } from '@prisma/client';
import { RateLimit } from 'nestjs-shield';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { SessionOnly } from '../../common/decorators/session-only.decorator';
import type { AuthenticatedUser } from '../../common/interfaces';
import { BackupSettingsService } from '../services/backup-settings.service';
import { ChangeBackupPasswordDto, SaveDestinationDto, SavePolicyDto, SetupBackupKeyDto } from '../dto';
import type { BackupDestinationDto, BackupKeyDto, BackupPolicyDto } from '../interfaces';

@Controller()
export class BackupSettingsController {
  constructor(private readonly service: BackupSettingsService) {}

  @Get('backup-key')
  key(@CurrentUser() user: AuthenticatedUser): Promise<BackupKeyDto> {
    return this.service.key(user.orgId);
  }

  @Roles(Role.owner, Role.admin)
  @SessionOnly()
  @Post('backup-key')
  setupKey(@CurrentUser() user: AuthenticatedUser, @Body() dto: SetupBackupKeyDto): Promise<BackupKeyDto> {
    return this.service.setupKey(user.orgId, dto.password);
  }

  @Roles(Role.owner, Role.admin)
  @SessionOnly()
  @RateLimit({ limit: 10, ttl: 60_000 })
  @Put('backup-key/password')
  @HttpCode(204)
  changePassword(@CurrentUser() user: AuthenticatedUser, @Body() dto: ChangeBackupPasswordDto): Promise<void> {
    return this.service.changePassword(user.orgId, dto.currentPassword, dto.newPassword);
  }

  @Get('backup-destinations')
  destinations(@CurrentUser() user: AuthenticatedUser): Promise<BackupDestinationDto[]> {
    return this.service.destinations(user.orgId);
  }

  @Roles(Role.owner, Role.admin)
  @SessionOnly()
  @Post('backup-destinations')
  createDestination(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SaveDestinationDto,
  ): Promise<BackupDestinationDto> {
    return this.service.createDestination(user.orgId, dto);
  }

  @Roles(Role.owner, Role.admin)
  @Post('backup-destinations/:id/test')
  @HttpCode(200)
  testDestination(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<BackupDestinationDto> {
    return this.service.testDestination(user.orgId, id);
  }

  @Roles(Role.owner, Role.admin)
  @SessionOnly()
  @Post('backup-destinations/:id/forget-host')
  @HttpCode(200)
  forgetHost(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<BackupDestinationDto> {
    return this.service.forgetHost(user.orgId, id);
  }

  @Roles(Role.owner, Role.admin)
  @Delete('backup-destinations/:id')
  @HttpCode(204)
  removeDestination(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<void> {
    return this.service.removeDestination(user.orgId, id);
  }

  @Roles(Role.owner, Role.admin)
  @Put('backup-policies/:subject')
  savePolicy(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subject') subject: string,
    @Body() dto: SavePolicyDto,
  ): Promise<BackupPolicyDto> {
    return this.service.savePolicy(user.orgId, subject, dto);
  }

  @Roles(Role.owner, Role.admin)
  @Delete('backup-policies/:subject')
  @HttpCode(204)
  removePolicy(@CurrentUser() user: AuthenticatedUser, @Param('subject') subject: string): Promise<void> {
    return this.service.removePolicy(user.orgId, subject);
  }
}
