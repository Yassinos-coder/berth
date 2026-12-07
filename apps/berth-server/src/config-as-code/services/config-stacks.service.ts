import { BadRequestException, forwardRef, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ActivityKind } from '@prisma/client';
import { BerthConfigParser, ConfigFields, type ConfigServiceEntry, type ServiceConfig } from '@berth/config';
import type { AuthenticatedUser } from '../../common/interfaces';
import { AgentRegistry } from '../../agent-gateway/registry/agent-registry.service';
import { ActivityService } from '../../activity/activity.service';
import { ConfigStackRepository } from '../repositories/config-stack.repository';
import { ConfigCreateMapper } from '../mappers/config-create.mapper';
import { ConfigDetectionMapper } from '../mappers/config-detection.mapper';
import { ConfigStackMapper } from '../mappers/config-stack.mapper';
import { ConfigPathValidator } from '../validators/config-path.validator';
import { ConfigPatchValidator } from '../validators/config-patch.validator';
import { ConfigSourceService } from './config-source.service';
import { ConfigSyncService } from './config-sync.service';
import { ConfigServiceCreator } from './config-service.creator';
import type {
  CreateConfigStackDto,
  DetectConfigQueryDto,
  PreviewConfigDto,
  SyncConfigStackDto,
} from '../dto/config.dto';
import type { ConfigDetectionDto, ConfigSecretValue, ConfigStackDto } from '../interfaces';

interface LoadedFile {
  text: string;
  sha: string | null;
  repo: string | null;
  branch: string | null;
  path: string;
}

interface CreatePlan {
  entry: ConfigServiceEntry;
  name: string;
  secrets: ConfigSecretValue[];
  patch?: ServiceConfig;
}

export interface ConfigStackSyncDto {
  stack: ConfigStackDto;
  failed: { serviceId: string; message: string }[];
  created: string[];
}

/** Detecting, deploying and re-syncing a whole berth.json. */
@Injectable()
export class ConfigStacksService {
  private readonly logger = new Logger(ConfigStacksService.name);

  constructor(
    private readonly configRepo: ConfigStackRepository,
    private readonly source: ConfigSourceService,
    private readonly sync: ConfigSyncService,
    private readonly creator: ConfigServiceCreator,
    @Inject(forwardRef(() => AgentRegistry))
    private readonly registry: AgentRegistry,
    private readonly activity: ActivityService,
  ) {}

  detect(orgId: string, query: DetectConfigQueryDto): Promise<ConfigDetectionDto> {
    return this.source.detect(orgId, query.repo, query.branch, query.rootDirectory);
  }

  preview(dto: PreviewConfigDto): ConfigDetectionDto {
    return ConfigDetectionMapper.fromText('berth.json', undefined, dto.document);
  }

  async get(orgId: string, id: string): Promise<ConfigStackDto> {
    const stack = await this.configRepo.findById(orgId, id);
    if (!stack) throw new NotFoundException('Config stack not found');
    return ConfigStackMapper.toDto(stack);
  }

  /**
   * Creates every service of a file and links them to one stack. All checks
   * run before the first service is created, and a failure part-way removes
   * what was created, so a stack is either fully deployed or not at all.
   */
  async create(user: AuthenticatedUser, dto: CreateConfigStackDto): Promise<ConfigStackDto> {
    if (!(await this.configRepo.serverExists(user.orgId, dto.serverId))) {
      throw new BadRequestException('Target server not found');
    }
    if (dto.environmentId && !(await this.configRepo.environmentExists(user.orgId, dto.environmentId))) {
      throw new BadRequestException('Environment not found');
    }

    const file = await this.load(user.orgId, dto);
    const parsed = BerthConfigParser.parse(file.text);
    if (!parsed.ok) {
      throw new BadRequestException({ message: `${file.path} is invalid`, errors: parsed.errors });
    }

    const plans = this.plan(parsed.services, dto);
    const taken = await this.configRepo.existingNames(dto.serverId, plans.map((plan) => plan.name));
    if (taken.length > 0) {
      throw new BadRequestException(`A service named ${taken.join(', ')} already exists on this server`);
    }

    const stack = await this.configRepo.create({
      orgId: user.orgId,
      serverId: dto.serverId,
      environmentId: dto.environmentId ?? null,
      repo: file.repo,
      branch: file.branch,
      path: file.path,
      mode: parsed.mode,
      lastSha: file.sha,
    });

    const created: string[] = [];
    try {
      for (const entry of ConfigCreateMapper.order(plans.map((plan) => plan.entry))) {
        const plan = plans.find((candidate) => candidate.entry === entry)!;
        created.push(
          await this.creator.create(user, stack, entry, { name: plan.name, secrets: plan.secrets, patch: plan.patch }),
        );
      }
    } catch (error) {
      for (const id of [...created].reverse()) {
        await this.creator.remove(user.orgId, id).catch((cleanup) =>
          this.logger.error(`could not remove ${id} after a failed stack deploy: ${String(cleanup)}`),
        );
      }
      await this.configRepo.delete(user.orgId, stack.id);
      throw error;
    }

    await this.registry.reconcileServer(dto.serverId);
    await this.activity.record(user.orgId, {
      kind: ActivityKind.deploy,
      title: `${file.path} deployed`,
      detail: `${created.length} service(s) from ${file.repo ? `${file.repo}@${file.branch}` : 'a pasted file'}`,
      actor: user.id,
    });
    return this.get(user.orgId, stack.id);
  }

  /**
   * Re-reads the file (the branch head, or a newly pasted document) and
   * applies it. Build settings of repository services take effect on their
   * next deploy; everything else applies right away.
   */
  async resync(user: AuthenticatedUser, id: string, dto: SyncConfigStackDto): Promise<ConfigStackSyncDto> {
    const stack = await this.configRepo.findById(user.orgId, id);
    if (!stack) throw new NotFoundException('Config stack not found');

    let input: { sha: string | null; text: string | null };
    if (stack.repo) {
      if (dto.document !== undefined) {
        throw new BadRequestException('This stack follows GitHub. Push the change to the repository instead.');
      }
      const sha = await this.source.headSha(user.orgId, stack.repo, stack.branch ?? 'main');
      input = { sha, text: await this.source.read(user.orgId, stack.repo, sha ?? stack.branch ?? 'main', stack.path) };
    } else {
      if (dto.document === undefined) throw new BadRequestException('Paste the updated berth.json');
      input = { sha: null, text: dto.document };
    }

    const secrets = Object.fromEntries((dto.services ?? []).map((service) => [service.key, service.secrets]));
    const result = await this.sync.syncStack(stack, input, user, secrets);
    for (const serverId of result.serverIds) await this.registry.reconcileServer(serverId);
    await this.activity.record(user.orgId, {
      kind: ActivityKind.deploy,
      title: `${stack.path} synced`,
      detail: `${result.applied.length} updated, ${result.created.length} created, ${result.failed.size} failed`,
      actor: user.id,
    });

    return {
      stack: await this.get(user.orgId, id),
      failed: [...result.failed].map(([serviceId, message]) => ({ serviceId, message })),
      created: result.created,
    };
  }

  /** Stops following the file. The services stay, with the settings they have now. */
  async remove(orgId: string, id: string): Promise<void> {
    const stack = await this.configRepo.findById(orgId, id);
    if (!stack) throw new NotFoundException('Config stack not found');
    await this.configRepo.delete(orgId, id);
  }

  private async load(orgId: string, dto: CreateConfigStackDto): Promise<LoadedFile> {
    if (dto.document !== undefined && dto.repo) {
      throw new BadRequestException('Give either a repository or a pasted berth.json, not both');
    }
    if (dto.document !== undefined) {
      return { text: dto.document, sha: null, repo: null, branch: null, path: 'berth.json' };
    }
    if (!dto.repo || !dto.branch) throw new BadRequestException('Choose a repository and a branch');

    const path = ConfigPathValidator.normalize(dto.path ?? 'berth.json');
    const sha = await this.source.headSha(orgId, dto.repo, dto.branch);
    const text = await this.source.read(orgId, dto.repo, sha ?? dto.branch, path);
    if (text === null) throw new BadRequestException(`${path} was not found in ${dto.repo}@${dto.branch}`);
    return { text, sha, repo: dto.repo, branch: dto.branch, path };
  }

  private plan(entries: ConfigServiceEntry[], dto: CreateConfigStackDto): CreatePlan[] {
    const inputs = new Map((dto.services ?? []).map((input) => [input.key ?? null, input]));
    const plans = entries
      .filter((entry) => !inputs.get(entry.key)?.skip)
      .map((entry) => {
        const input = inputs.get(entry.key);
        const name = entry.key ?? input?.name?.trim();
        if (!name) throw new BadRequestException('Give the service a name');
        const patch = input?.overrides ? ConfigPatchValidator.parse(input.overrides, name) : undefined;
        const effective = patch ? ConfigFields.merge(entry.config, patch) : entry.config;
        const secrets = input?.secrets ?? [];
        const missing = ConfigCreateMapper.missingSecrets(effective, secrets);
        if (missing.length > 0) {
          throw new BadRequestException(`${name} needs a value for ${missing.join(', ')}`);
        }
        return { entry, name, secrets, patch };
      });
    if (plans.length === 0) throw new BadRequestException('Choose at least one service to deploy');
    return plans;
  }
}
