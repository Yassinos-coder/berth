import { Controller, Get, Param, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { SessionOnly } from '../../common/decorators/session-only.decorator';
import type { AuthenticatedUser } from '../../common/interfaces';
import { DataBrowserService } from '../services/data-browser.service';
import { RowsQueryDto, TablesQueryDto } from '../dto';
import type { DataRows, DataTables } from '../interfaces';

@Roles(Role.owner, Role.admin)
@SessionOnly()
@Controller('services/:serviceId/data')
export class DataBrowserController {
  constructor(private readonly service: DataBrowserService) {}

  @Get('tables')
  tables(
    @CurrentUser() user: AuthenticatedUser,
    @Param('serviceId') serviceId: string,
    @Query() query: TablesQueryDto,
  ): Promise<DataTables> {
    return this.service.tables(user.orgId, serviceId, query.database);
  }

  @Get('rows')
  rows(
    @CurrentUser() user: AuthenticatedUser,
    @Param('serviceId') serviceId: string,
    @Query() query: RowsQueryDto,
  ): Promise<DataRows> {
    return this.service.rows(user, serviceId, query);
  }
}
