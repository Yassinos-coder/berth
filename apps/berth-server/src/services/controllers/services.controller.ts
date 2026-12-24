import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import {
  ServicesService,
  type ServiceAction,
} from '../services/services.service';
import { ConnectionService } from '../services/connection.service';
import { DatabaseConfigService } from '../services/database-config.service';
import { ServerSettingsDto } from '../dto/database-config.dto';
import { CreateServiceDto } from '../dto/create-service.dto';
import { UpdateServiceDto } from '../dto/update-service.dto';
import { ScaleServiceDto } from '../dto/scale-service.dto';
import { MoveServiceDto } from '../dto/move-service.dto';
import { ServiceMoveService } from '../services/service-move.service';
import { SetEnvDto } from '../dto/set-env.dto';
import { AddInternalDomainDto } from '../dto/add-internal-domain.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../common/interfaces';
import type {
  ConnectionDto,
  DatabaseConfig,
  LogLine,
  MetricPeak,
  MetricPoint,
  ServiceDto,
} from '../interfaces';

const ACTIONS: ServiceAction[] = ['start', 'stop', 'restart', 'redeploy'];

@Controller('services')
export class ServicesController {
  constructor(
    private readonly servicesService: ServicesService,
    private readonly connectionService: ConnectionService,
    private readonly serviceMove: ServiceMoveService,
    private readonly databaseConfig: DatabaseConfigService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser): Promise<ServiceDto[]> {
    return this.servicesService.list(user.orgId);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Get(':id/connection')
  connection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ConnectionDto> {
    return this.connectionService.get(user.orgId, id);
  }

  @Get(':id')
  getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ServiceDto> {
    return this.servicesService.getById(user.orgId, id);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Get(':id/server-settings')
  serverSettings(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<DatabaseConfig> {
    return this.databaseConfig.get(user.orgId, id);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Put(':id/server-settings')
  saveServerSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ServerSettingsDto,
  ): Promise<DatabaseConfig> {
    return this.databaseConfig.save(user, id, dto.settings);
  }

  @Get(':id/logs')
  logs(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<LogLine[]> {
    return this.servicesService.logs(user.orgId, id);
  }

  @Get(':id/metrics')
  metrics(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<MetricPoint[]> {
    return this.servicesService.metrics(user.orgId, id);
  }

  @Get(':id/metrics/peak')
  metricsPeak(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<MetricPeak> {
    return this.servicesService.metricsPeak(user.orgId, id);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Get(':id/env')
  getEnv(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ key: string; value: string; isSecret: boolean }[]> {
    return this.servicesService.getEnv(user.orgId, id);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Put(':id/env')
  setEnv(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: SetEnvDto,
  ): Promise<{ key: string; value: string; isSecret: boolean }[]> {
    return this.servicesService.setEnv(user, id, dto.env);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateServiceDto,
  ): Promise<ServiceDto> {
    return this.servicesService.create(user, dto);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateServiceDto,
  ): Promise<ServiceDto> {
    return this.servicesService.updateSettings(user, id, dto);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Post(':id/move')
  @HttpCode(200)
  move(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: MoveServiceDto,
  ): Promise<ServiceDto> {
    return this.serviceMove.move(user, id, dto);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Post(':id/scale')
  scale(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ScaleServiceDto,
  ): Promise<ServiceDto> {
    return this.servicesService.scale(user, id, dto);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Post(':id/internal-domains')
  addInternalDomain(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AddInternalDomainDto,
  ): Promise<ServiceDto> {
    return this.servicesService.addInternalDomain(user, id, dto.domain);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Delete(':id/internal-domains/:domain')
  removeInternalDomain(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('domain') domain: string,
  ): Promise<ServiceDto> {
    return this.servicesService.removeInternalDomain(user, id, domain);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Post(':id/:action')
  runAction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('action') action: string,
  ): Promise<{ ok: boolean }> {
    if (!ACTIONS.includes(action as ServiceAction)) {
      throw new BadRequestException(`Unknown action "${action}"`);
    }
    return this.servicesService.runAction(user, id, action as ServiceAction);
  }

  @Roles(Role.owner, Role.admin, Role.deployer)
  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<void> {
    return this.servicesService.remove(user.orgId, id);
  }
}
