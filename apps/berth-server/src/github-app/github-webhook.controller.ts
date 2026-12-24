import { Controller, forwardRef, Headers, Inject, Post, RawBodyRequest, Req, UnauthorizedException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { DeploymentStatus, DeploymentTrigger, Role } from '@prisma/client';
import { Public } from '../common/decorators/public.decorator';
import { SkipCsrf } from '../common/decorators/skip-csrf.decorator';
import { AgentRegistry } from '../agent-gateway/registry/agent-registry.service';
import { GithubAppService } from './github-app.service';
import { GithubInstallationRepository } from './github-installation.repository';
import { PrismaService } from '../prisma/prisma.service';
import { PreviewsService } from '../previews/services/previews.service';
import { PullRequestEventValidator } from '../previews/validators/pull-request-event.validator';
import { ConfigSyncService } from '../config-as-code/services/config-sync.service';
import { WatchPathsValidator } from './validators/watch-paths.validator';

@Public()
@SkipCsrf()
@Controller('webhooks/github')
export class GithubWebhookController {
  constructor(private readonly github: GithubAppService, private readonly installations: GithubInstallationRepository, private readonly prisma: PrismaService, private readonly agents: AgentRegistry, private readonly previews: PreviewsService, @Inject(forwardRef(() => ConfigSyncService)) private readonly configSync: ConfigSyncService) {}

  @Post()
  async receive(@Req() request: RawBodyRequest<Request>, @Headers('x-hub-signature-256') signature = '', @Headers('x-github-event') event = '') {
    const secret = await this.github.webhookSecret();
    const expected = `sha256=${createHmac('sha256', secret).update(request.rawBody ?? Buffer.alloc(0)).digest('hex')}`;
    if (!secret || signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new UnauthorizedException('Invalid GitHub signature');
    const body = request.body as Record<string, any>;
    if (event === 'installation' && body.action === 'deleted') {
      await this.installations.deleteByInstallationId(body.installation.id);
      return { ok: true };
    }
    if (!['push', 'pull_request'].includes(event) || !body.installation?.id) return { ok: true };
    const installation = await this.installations.findByInstallationId(body.installation.id);
    if (!installation) return { ok: true };
    if (event === 'pull_request') {
      const pullRequest = PullRequestEventValidator.parse(body);
      if (!pullRequest) return { ok: true };
      return { ok: true, previews: await this.previews.handle(installation.orgId, pullRequest) };
    }
    const branch = String(body.ref ?? '').replace('refs/heads/', '');
    // berth.json is read at the pushed commit before anything deploys, so the
    // build and the settings always come from the same commit.
    const actor = { id: `github:${body.sender?.login ?? 'push'}`, orgId: installation.orgId, role: Role.owner };
    const sync = await this.configSync.syncForPush(installation.orgId, body.repository.full_name, branch, body.after, actor);
    const created = new Set(sync.created);
    const changedFiles = WatchPathsValidator.changedFiles(body);
    const services = (await this.prisma.service.findMany({
      where: { orgId: installation.orgId, sourceKind: 'git', repo: body.repository.full_name, branch },
      include: { configStack: { select: { path: true } } },
    })).filter((service) => !created.has(service.id) && service.autoDeploy && WatchPathsValidator.shouldDeploy(service.watchPaths, changedFiles));
    await Promise.all(services.map(async (service) => {
      const deployment = { orgId: installation.orgId, serviceId: service.id, trigger: DeploymentTrigger.push, branch, commitSha: body.after, commitMessage: body.head_commit?.message, author: body.sender?.login, configPath: service.configStack?.path };
      const configError = sync.failed.get(service.id);
      if (configError) {
        await this.prisma.deployment.create({ data: { ...deployment, status: DeploymentStatus.failed, configError } });
        return;
      }
      await this.prisma.service.update({ where: { id: service.id }, data: { specHash: body.after, rollbackCommitSha: null } });
      await this.prisma.deployment.create({ data: { ...deployment, status: DeploymentStatus.queued } });
    }));
    // One reconcile per server, after every new commit is recorded. No forced
    // rebuild: the new commit already changes the spec, and forcing also throws
    // away the build cache.
    const pushed = services.filter((service) => !sync.failed.has(service.id)).map((service) => service.serverId);
    for (const serverId of new Set([...sync.serverIds, ...pushed])) await this.agents.reconcileServer(serverId);
    return { ok: true, deployments: services.length, created: sync.created.length, configFailures: sync.failed.size };
  }
}
