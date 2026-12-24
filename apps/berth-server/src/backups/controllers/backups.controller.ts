import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { Role } from '@prisma/client';
import { MaxPayload, RateLimit } from 'nestjs-shield';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { SessionOnly } from '../../common/decorators/session-only.decorator';
import type { AuthenticatedUser } from '../../common/interfaces';
import { BackupsService } from '../services/backups.service';
import { CheckPasswordDto, ImportBackupQueryDto, ListBackupsQueryDto, RestoreBackupDto } from '../dto';
import type { BackupDto, BackupSubjectDto } from '../interfaces';

const MAX_UPLOAD_BYTES = 100 * 1024 ** 3;
const PASSWORD_ATTEMPTS = { limit: 10, ttl: 60_000 };

@Controller('backups')
export class BackupsController {
  constructor(private readonly service: BackupsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListBackupsQueryDto): Promise<BackupDto[]> {
    return this.service.list(user.orgId, query.subject);
  }

  @Get('subjects')
  subjects(@CurrentUser() user: AuthenticatedUser): Promise<BackupSubjectDto[]> {
    return this.service.subjects(user.orgId);
  }

  @Roles(Role.owner, Role.admin)
  @SessionOnly()
  @Get(':id/download')
  download(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Res() response: Response): Promise<void> {
    return this.service.download(user.orgId, id, response);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Post('run/:subject')
  @HttpCode(202)
  run(@CurrentUser() user: AuthenticatedUser, @Param('subject') subject: string): Promise<{ backupId: string }> {
    return this.service.run(user.orgId, subject);
  }

  @Roles(Role.owner, Role.admin)
  @MaxPayload({ maxBodyBytes: MAX_UPLOAD_BYTES })
  @Post('import')
  import(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ImportBackupQueryDto,
    @Req() request: Request,
  ): Promise<{ backupId: string; encrypted: boolean }> {
    return this.service.import(user.orgId, query.subject, query.fileName, request);
  }

  @Roles(Role.owner, Role.admin)
  @SessionOnly()
  @RateLimit(PASSWORD_ATTEMPTS)
  @Post(':id/check-password')
  @HttpCode(204)
  checkPassword(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CheckPasswordDto,
  ): Promise<void> {
    return this.service.checkPassword(user.orgId, id, dto.password);
  }

  @Roles(Role.owner, Role.admin)
  @SessionOnly()
  @RateLimit(PASSWORD_ATTEMPTS)
  @Post(':id/restore')
  @HttpCode(202)
  restore(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RestoreBackupDto,
  ): Promise<void> {
    return this.service.restore(user, id, dto);
  }

  @Roles(Role.owner, Role.admin)
  @SessionOnly()
  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<void> {
    return this.service.remove(user.orgId, id);
  }
}
