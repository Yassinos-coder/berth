import { HttpException, Injectable, Logger } from '@nestjs/common';
import { BerthConfigParser } from '@berth/config';
import type { AuthenticatedUser } from '../../common/interfaces';
import { ConfigStackRepository } from '../repositories/config-stack.repository';
import { ConfigCreateMapper } from '../mappers/config-create.mapper';
import { ConfigApplyService } from './config-apply.service';
import { ConfigSourceService } from './config-source.service';
import { ConfigServiceCreator } from './config-service.creator';
import type { ConfigSecretValue, ConfigStackWithServices, ConfigSyncResult } from '../interfaces';

const MAX_REPORTED_ERRORS = 3;

function messageOf(error: unknown): string {
  if (error instanceof HttpException) return error.message;
  return error instanceof Error ? error.message : String(error);
}

function emptyResult(): ConfigSyncResult {
  return { failed: new Map(), created: [], applied: [], serverIds: [] };
}

/** Re-reads a berth.json and makes every service it declares match it. */
@Injectable()
export class ConfigSyncService {
  private readonly logger = new Logger(ConfigSyncService.name);

  constructor(
    private readonly configRepo: ConfigStackRepository,
    private readonly apply: ConfigApplyService,
    private readonly source: ConfigSourceService,
    private readonly creator: ConfigServiceCreator,
  ) {}

  /** Every stack that follows repo+branch, read at the pushed commit. */
  async syncForPush(orgId: string, repo: string, branch: string, sha: string, actor: AuthenticatedUser): Promise<ConfigSyncResult> {
    const result = emptyResult();
    for (const stack of await this.configRepo.findByRepoBranch(orgId, repo, branch)) {
      let text: string | null;
      try {
        text = await this.source.read(orgId, repo, sha, stack.path);
      } catch (error) {
        this.logger.warn(`berth.json for stack ${stack.id} could not be read: ${messageOf(error)}`);
        await this.failAll(stack, `${stack.path} could not be read from GitHub. Try again in a minute.`, result);
        continue;
      }
      ConfigSyncService.merge(result, await this.syncStack(stack, { sha, text }, actor));
    }
    return result;
  }

  async syncStack(
    stack: ConfigStackWithServices,
    input: { sha: string | null; text: string | null },
    actor: AuthenticatedUser,
    secrets: Record<string, ConfigSecretValue[]> = {},
  ): Promise<ConfigSyncResult> {
    const result = emptyResult();
    const at = input.sha ? ` at ${input.sha.slice(0, 7)}` : '';
    if (input.text === null) return this.failAll(stack, `${stack.path} was not found${at}`, result);

    const parsed = BerthConfigParser.parse(input.text);
    if (!parsed.ok) {
      const details = parsed.errors
        .slice(0, MAX_REPORTED_ERRORS)
        .map((issue) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message))
        .join('; ');
      return this.failAll(stack, `${stack.path}${at} is invalid: ${details}`, result);
    }
    if (parsed.mode !== stack.mode) {
      return this.failAll(
        stack,
        `${stack.path} changed from a ${stack.mode}-service to a ${parsed.mode}-service file. Unlink and link the services again.`,
        result,
      );
    }

    const errors: string[] = [];
    const declared = new Set(parsed.services.map((entry) => entry.key));
    for (const entry of ConfigCreateMapper.order(parsed.services)) {
      const member = stack.services.find((service) => service.configKey === entry.key);
      if (member) {
        try {
          await this.apply.applyFile(stack.orgId, member.id, entry.config);
          result.applied.push(member.id);
        } catch (error) {
          result.failed.set(member.id, messageOf(error));
          errors.push(messageOf(error));
        }
        continue;
      }
      if (parsed.mode !== 'multi' || entry.key === null) continue;
      try {
        result.created.push(
          await this.creator.create(actor, stack, entry, { secrets: secrets[entry.key] ?? [] }),
        );
      } catch (error) {
        errors.push(`${entry.key}: ${messageOf(error)}`);
      }
    }

    for (const member of stack.services.filter((service) => !declared.has(service.configKey))) {
      await this.configRepo.forgetSnapshot(member.id);
    }

    await this.configRepo.markSynced(stack.id, input.sha, errors.length > 0 ? errors.join('; ') : null);
    result.serverIds.push(stack.serverId);
    return result;
  }

  private async failAll(stack: ConfigStackWithServices, message: string, result: ConfigSyncResult): Promise<ConfigSyncResult> {
    for (const service of stack.services) result.failed.set(service.id, message);
    await this.configRepo.markFailed(stack.id, message);
    return result;
  }

  private static merge(into: ConfigSyncResult, from: ConfigSyncResult): void {
    from.failed.forEach((message, id) => into.failed.set(id, message));
    into.created.push(...from.created);
    into.applied.push(...from.applied);
    into.serverIds.push(...from.serverIds.filter((id) => !into.serverIds.includes(id)));
  }
}
