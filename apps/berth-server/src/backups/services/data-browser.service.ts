import { BadRequestException, Injectable } from '@nestjs/common';
import { ActivityKind } from '@prisma/client';
import type { BackupEngine, DataQuery } from '@berth/protocol';
import { AgentRequests } from '../../agent-gateway/requests/agent-requests.service';
import { ActivityService } from '../../activity/activity.service';
import { BackupConfigRepository } from '../repositories/backup-config.repository';
import { BackupPlanService } from './backup-plan.service';
import type { RowsQueryDto } from '../dto';
import type { AuthenticatedUser } from '../../common/interfaces';
import { DATA_ENGINES, type DataRows, type DataTables } from '../interfaces';

const QUERY_TIMEOUT_MS = 30_000;

/** Read-only look inside a database service. */
@Injectable()
export class DataBrowserService {
  constructor(
    private readonly plan: BackupPlanService,
    private readonly config: BackupConfigRepository,
    private readonly requests: AgentRequests,
    private readonly activity: ActivityService,
  ) {}

  tables(orgId: string, serviceId: string, database = ''): Promise<DataTables> {
    return this.query(orgId, serviceId, { op: 'tables', database }) as Promise<DataTables>;
  }

  async rows(user: AuthenticatedUser, serviceId: string, dto: RowsQueryDto): Promise<DataRows> {
    const offset = dto.offset ?? 0;
    const rows = (await this.query(user.orgId, serviceId, {
      op: 'rows',
      database: dto.database ?? '',
      schema: dto.schema ?? '',
      table: dto.table,
      offset,
    })) as DataRows;
    // Who looked at which table is worth knowing; paging through it is not.
    if (offset === 0) {
      const subject = await this.plan.subject(user.orgId, serviceId);
      await this.activity.record(user.orgId, {
        kind: ActivityKind.system,
        title: `Viewed data in ${subject.name}`,
        detail: [dto.database, dto.schema, dto.table].filter(Boolean).join('.'),
        actor: user.id,
      });
    }
    return rows;
  }

  private async query(orgId: string, serviceId: string, query: DataQuery): Promise<unknown> {
    const subject = await this.plan.subject(orgId, serviceId);
    const policy = await this.config.policy(orgId, subject.subject);
    const engine = (policy?.engine as BackupEngine | undefined) ?? subject.suggested.engine;
    if (!DATA_ENGINES.includes(engine)) throw new BadRequestException('This service is not a database Berth can read');
    return this.requests.request(
      subject.serverId,
      {
        kind: 'query',
        containerName: subject.containerName,
        engine,
        port: policy?.port ?? subject.suggested.port,
        query,
      },
      QUERY_TIMEOUT_MS,
    );
  }
}
