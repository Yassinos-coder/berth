import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type { ConfigStack, Prisma } from '@prisma/client';
import { ConfigFields, type ConfigServiceEntry, type ServiceConfig } from '@berth/config';
import type { AuthenticatedUser } from '../../common/interfaces';
import { ServicesService } from '../../services/services/services.service';
import { ConfigStackRepository } from '../repositories/config-stack.repository';
import { ConfigCreateMapper } from '../mappers/config-create.mapper';
import { ConfigApplyService } from './config-apply.service';
import type { ConfigSecretValue } from '../interfaces';

export interface ConfigCreateOptions {
  /** Service name; required for a single-service file, whose entry has no key. */
  name?: string;
  secrets: ConfigSecretValue[];
  /** Settings changed before the first deploy. They start out as overrides. */
  patch?: ServiceConfig;
}

/**
 * Creates the service for one file entry. Goes through ServicesService so
 * capacity checks, templates and the first deployment work as for any new
 * service. ServicesService itself depends on this module, so it is looked up
 * at call time instead of injected.
 */
@Injectable()
export class ConfigServiceCreator {
  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly configRepo: ConfigStackRepository,
    private readonly apply: ConfigApplyService,
  ) {}

  async create(
    actor: AuthenticatedUser,
    stack: ConfigStack,
    entry: ConfigServiceEntry,
    options: ConfigCreateOptions,
  ): Promise<string> {
    const name = entry.key ?? options.name ?? '';
    const desired = options.patch ? ConfigFields.merge(entry.config, options.patch) : entry.config;
    const dto = ConfigCreateMapper.toCreateDto(desired, {
      name,
      serverId: stack.serverId,
      environmentId: stack.environmentId,
      repo: stack.repo,
      branch: stack.branch,
      secrets: options.secrets,
    });

    const services = this.services();
    const created = await services.create(actor, dto, { deferReconcile: true });
    try {
      await this.configRepo.linkService(actor.orgId, created.id, {
        configStackId: stack.id,
        configKey: entry.key,
        configSnapshot: entry.config as Prisma.InputJsonValue,
      });
      await this.apply.apply(actor.orgId, created.id, desired);
      await this.apply.recordOverrides(actor.orgId, created.id);
    } catch (error) {
      // A half-configured service is worse than none: the file can be fixed and synced again.
      await services.remove(actor.orgId, created.id);
      throw error;
    }
    return created.id;
  }

  async remove(orgId: string, serviceId: string): Promise<void> {
    await this.services().remove(orgId, serviceId);
  }

  private services(): ServicesService {
    return this.moduleRef.get(ServicesService, { strict: false });
  }
}
