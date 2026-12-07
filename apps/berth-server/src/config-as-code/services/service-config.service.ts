import { BadRequestException, forwardRef, Inject, Injectable } from '@nestjs/common';
import { ActivityKind, type Prisma } from '@prisma/client';
import {
  BerthConfigParser,
  ConfigExporter,
  ConfigFields,
  ConfigOverrides,
  type ConfigServiceEntry,
} from '@berth/config';
import type { AuthenticatedUser } from '../../common/interfaces';
import { AgentRegistry } from '../../agent-gateway/registry/agent-registry.service';
import { ActivityService } from '../../activity/activity.service';
import { ConfigStackRepository, type ServiceWithConfigState } from '../repositories/config-stack.repository';
import { ConfigStackMapper } from '../mappers/config-stack.mapper';
import { ConfigPathValidator } from '../validators/config-path.validator';
import { ConfigApplyService } from './config-apply.service';
import { ConfigSourceService } from './config-source.service';
import type { ConfigExportDto, ServiceConfigStatusDto } from '../interfaces';

/** Config-as-code actions on one service: status, revert, link, unlink, export. */
@Injectable()
export class ServiceConfigService {
  constructor(
    private readonly configRepo: ConfigStackRepository,
    private readonly apply: ConfigApplyService,
    private readonly source: ConfigSourceService,
    @Inject(forwardRef(() => AgentRegistry))
    private readonly registry: AgentRegistry,
    private readonly activity: ActivityService,
  ) {}

  async status(orgId: string, serviceId: string): Promise<ServiceConfigStatusDto> {
    const state = await this.apply.load(orgId, serviceId);
    if (!state.configStackId || !state.configStack) {
      return { linked: false, inFile: false, overrides: [], missingSecrets: [] };
    }
    const snapshot = this.apply.snapshotOf(state);
    const actual = this.apply.actualOf(state);
    const secretKeys = new Set(state.envVars.filter((item) => item.isSecret).map((item) => item.key));
    return {
      linked: true,
      stack: ConfigStackMapper.toSummary(state.configStack),
      key: state.configKey,
      inFile: snapshot !== null,
      overrides: snapshot
        ? state.configOverrides.map((path) => ({
            path,
            fileValue: ConfigFields.get(snapshot, path),
            currentValue: ConfigFields.get(actual, path),
          }))
        : [],
      missingSecrets: (snapshot?.secrets ?? []).filter((key) => !secretKeys.has(key)),
    };
  }

  /** Puts overridden settings back to the file values. No paths reverts all of them. */
  async revert(user: AuthenticatedUser, serviceId: string, paths?: string[]): Promise<ServiceConfigStatusDto> {
    const state = await this.apply.load(user.orgId, serviceId);
    const snapshot = this.apply.snapshotOf(state);
    if (!snapshot) throw new BadRequestException('No berth.json manages this service');

    const reverting = new Set(paths && paths.length > 0 ? paths : state.configOverrides);
    const kept = state.configOverrides.filter((path) => !reverting.has(path));
    const desired = ConfigOverrides.effective(snapshot, this.apply.actualOf(state), kept);

    await this.apply.apply(user.orgId, serviceId, desired);
    await this.apply.recordOverrides(user.orgId, serviceId);
    await this.registry.reconcileServer(state.serverId);
    await this.activity.record(user.orgId, {
      kind: ActivityKind.deploy,
      title: `${state.name} reverted to berth.json`,
      detail: [...reverting].join(', ') || 'No overrides',
      actor: user.id,
    });
    return this.status(user.orgId, serviceId);
  }

  /**
   * Makes an existing repository service follow a berth.json from its
   * branch head. The file wins: its settings are applied right away.
   */
  async link(user: AuthenticatedUser, serviceId: string, path: string | undefined): Promise<ServiceConfigStatusDto> {
    const state = await this.apply.load(user.orgId, serviceId);
    if (state.sourceKind !== 'git' || !state.repo) {
      throw new BadRequestException(
        'Only a service built from a GitHub repository can follow a berth.json. Paste the file on the New service page instead.',
      );
    }
    if (state.configStackId) throw new BadRequestException('This service already follows a berth.json');

    const branch = state.branch ?? 'main';
    const sha = await this.source.headSha(user.orgId, state.repo, branch);
    const { text, path: foundPath } = await this.find(user.orgId, state, sha ?? branch, path);
    const parsed = BerthConfigParser.parse(text);
    if (!parsed.ok) throw new BadRequestException({ message: `${foundPath} is invalid`, errors: parsed.errors });

    const entry = this.entryFor(parsed.mode, parsed.services, state.name);
    const stack =
      (parsed.mode === 'multi'
        ? (await this.configRepo.findByRepoBranch(user.orgId, state.repo, branch)).find(
            (candidate) =>
              candidate.path === foundPath &&
              candidate.serverId === state.serverId &&
              candidate.mode === 'multi' &&
              !candidate.services.some((member) => member.configKey === entry.key),
          )
        : undefined) ??
      (await this.configRepo.create({
        orgId: user.orgId,
        serverId: state.serverId,
        environmentId: state.environmentId,
        repo: state.repo,
        branch,
        path: foundPath,
        mode: parsed.mode,
        lastSha: sha,
      }));

    await this.configRepo.linkService(user.orgId, serviceId, {
      configStackId: stack.id,
      configKey: entry.key,
      configSnapshot: entry.config as Prisma.InputJsonValue,
    });
    try {
      await this.apply.applyFile(user.orgId, serviceId, entry.config);
    } catch (error) {
      await this.configRepo.unlinkService(user.orgId, serviceId);
      await this.configRepo.deleteIfEmpty(stack.id);
      throw error;
    }

    await this.registry.reconcileServer(state.serverId);
    await this.activity.record(user.orgId, {
      kind: ActivityKind.deploy,
      title: `${state.name} now follows ${foundPath}`,
      detail: 'Redeploy to rebuild with the file build settings.',
      actor: user.id,
    });
    return this.status(user.orgId, serviceId);
  }

  /** Stops following the file. The service keeps the settings it has now. */
  async unlink(user: AuthenticatedUser, serviceId: string): Promise<void> {
    const state = await this.apply.load(user.orgId, serviceId);
    if (!state.configStackId) return;
    await this.configRepo.unlinkService(user.orgId, serviceId);
    await this.configRepo.deleteIfEmpty(state.configStackId);
  }

  /**
   * The berth.json to commit: the file with every panel override folded in,
   * or, for an unmanaged service, its current settings as a new file.
   */
  async export(orgId: string, serviceId: string): Promise<ConfigExportDto> {
    const state = await this.apply.load(orgId, serviceId);
    if (!state.configStackId || !state.configStack) {
      const text = ConfigExporter.toText({ mode: 'single', services: [{ key: null, config: this.apply.actualOf(state) }] });
      return { path: 'berth.json', mode: 'single', text };
    }

    const stack = await this.configRepo.findById(orgId, state.configStackId);
    const members = stack?.services ?? [];
    const entries: ConfigServiceEntry[] = [];
    for (const member of members) {
      const memberState = member.id === state.id ? state : await this.apply.load(orgId, member.id);
      const snapshot = this.apply.snapshotOf(memberState);
      if (!snapshot) continue;
      entries.push({
        key: memberState.configKey,
        config: ConfigOverrides.effective(snapshot, this.apply.actualOf(memberState), memberState.configOverrides),
      });
    }
    const mode = state.configStack.mode as 'single' | 'multi';
    return { path: state.configStack.path, mode, text: ConfigExporter.toText({ mode, services: entries }) };
  }

  private async find(
    orgId: string,
    state: ServiceWithConfigState,
    ref: string,
    path: string | undefined,
  ): Promise<{ text: string; path: string }> {
    const candidates = path ? [ConfigPathValidator.normalize(path)] : ConfigPathValidator.candidates(state.rootDirectory);
    for (const candidate of candidates) {
      const text = await this.source.read(orgId, state.repo!, ref, candidate);
      if (text !== null) return { text, path: candidate };
    }
    throw new BadRequestException(`No berth.json found in ${state.repo}@${state.branch ?? 'main'} (looked at ${candidates.join(', ')})`);
  }

  private entryFor(mode: 'single' | 'multi', services: ConfigServiceEntry[], name: string): ConfigServiceEntry {
    if (mode === 'single') return services[0];
    const entry = services.find((candidate) => candidate.key === name);
    if (!entry) {
      throw new BadRequestException(
        `berth.json declares ${services.map((candidate) => candidate.key).join(', ')} but no service named ${name}`,
      );
    }
    return entry;
  }
}
