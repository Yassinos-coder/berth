import { Injectable, NotFoundException } from '@nestjs/common';
import { ActivityKind } from '@prisma/client';
import { ActivityService } from '../../activity/activity.service';
import { AgentRegistry } from '../../agent-gateway/registry/agent-registry.service';
import type { AuthenticatedUser } from '../../common/interfaces';
import { DatabaseSettingsUtil } from '../../common/database/database-settings.util';
import { ServiceRepository } from '../repositories/service.repository';
import { DatabaseConfigValidator } from '../validators/database-config.validator';
import type { DatabaseConfig } from '../interfaces';

/** Server settings of a database made from a template. Startup scripts are fixed at creation. */
@Injectable()
export class DatabaseConfigService {
  constructor(
    private readonly repository: ServiceRepository,
    private readonly registry: AgentRegistry,
    private readonly activity: ActivityService,
  ) {}

  async get(orgId: string, id: string): Promise<DatabaseConfig> {
    const service = await this.find(orgId, id);
    return {
      supported: DatabaseSettingsUtil.takesSettings(service.templateKind),
      settings: service.serverSettings,
    };
  }

  async save(user: AuthenticatedUser, id: string, lines: string[]): Promise<DatabaseConfig> {
    const service = await this.find(user.orgId, id);
    const settings = DatabaseConfigValidator.settings(service.templateKind, lines);
    await this.repository.setServerSettings(user.orgId, id, settings);
    await this.activity.record(user.orgId, {
      kind: ActivityKind.deploy,
      title: `${service.name} server settings changed`,
      detail: settings.map((setting) => setting.split('=')[0]).join(', ') || 'Back to the defaults',
      actor: user.id,
    });
    await this.registry.reconcileServer(service.serverId, [id]);
    return { supported: DatabaseSettingsUtil.takesSettings(service.templateKind), settings };
  }

  private async find(orgId: string, id: string) {
    const service = await this.repository.findById(orgId, id);
    if (!service) throw new NotFoundException('Service not found');
    return service;
  }
}
