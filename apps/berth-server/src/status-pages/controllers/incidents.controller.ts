import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../common/interfaces';
import { IncidentsService } from '../services/incidents.service';
import { CreateIncidentDto } from '../dto/create-incident.dto';
import { IncidentUpdateBodyDto } from '../dto/incident-update.dto';
import { UpdateIncidentDto } from '../dto/update-incident.dto';

@Controller('incidents')
export class IncidentsController {
  constructor(private readonly incidents: IncidentsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.incidents.list(user.orgId);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateIncidentDto) {
    return this.incidents.create(user.orgId, dto);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Post(':id/updates')
  addUpdate(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: IncidentUpdateBodyDto) {
    return this.incidents.addUpdate(user.orgId, id, dto);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Patch(':id')
  update(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: UpdateIncidentDto) {
    return this.incidents.update(user.orgId, id, dto);
  }

  @Roles(Role.owner, Role.admin)
  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.incidents.remove(user.orgId, id);
  }
}
