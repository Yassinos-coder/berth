import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../common/interfaces';
import { StatusPagesService } from '../services/status-pages.service';
import { CreateStatusPageDto } from '../dto/create-status-page.dto';
import { UpdateStatusPageDto } from '../dto/update-status-page.dto';

@Controller('status-pages')
export class StatusPagesController {
  constructor(private readonly pages: StatusPagesService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.pages.list(user.orgId);
  }

  @Roles(Role.owner, Role.admin)
  @Get('dns-check')
  dnsCheck(@CurrentUser() user: AuthenticatedUser, @Query('domain') domain = '') {
    return this.pages.dnsCheck(user.orgId, domain);
  }

  @Roles(Role.owner, Role.admin)
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateStatusPageDto) {
    return this.pages.create(user.orgId, dto);
  }

  @Roles(Role.owner, Role.admin)
  @Patch(':id')
  update(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: UpdateStatusPageDto) {
    return this.pages.update(user.orgId, id, dto);
  }

  @Roles(Role.owner, Role.admin)
  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.pages.remove(user.orgId, id);
  }
}
