import { describe, expect, it, vi } from 'vitest';
import { DeploymentTrigger, ServiceState, SourceKind } from '@prisma/client';
import { ServicesService } from './services.service';

const user = { id: 'user-1', orgId: 'org-1' } as never;
const head = { sha: 'b'.repeat(40), message: 'Fix the greeting', author: 'dev' };

function build(
  overrides: Record<string, unknown> = {},
  branchHead: () => Promise<unknown> = () => Promise.resolve(head),
  configFailure?: string,
) {
  const stored = {
    id: 'svc-1',
    orgId: 'org-1',
    serverId: 'srv-1',
    state: ServiceState.running,
    sourceKind: SourceKind.git,
    repo: 'acme/app',
    branch: 'production',
    ...overrides,
  };
  const repository = {
    findById: vi.fn().mockResolvedValue(stored),
    updateStateWithCapacity: vi.fn().mockResolvedValue({ status: 'ok', value: true }),
    setSpecHash: vi.fn().mockResolvedValue(undefined),
  };
  const deployments = {
    clearServiceCommitPin: vi.fn().mockResolvedValue(undefined),
    create: vi.fn().mockResolvedValue({}),
  };
  const registry = { reconcileServer: vi.fn().mockResolvedValue(undefined) };
  const github = {
    branchHead: vi.fn(branchHead),
    readFile: vi.fn().mockResolvedValue('{"deploy":{"replicas":2}}'),
  };
  const stack = { id: 'stack-1', repo: 'acme/app', branch: 'production', path: 'berth.json', services: [] };
  const configSync = {
    syncStack: vi.fn().mockResolvedValue({
      failed: new Map(configFailure ? [['svc-1', configFailure]] : []),
      created: [],
      applied: [],
      serverIds: [],
    }),
  };
  const configStacks = {
    findById: vi.fn().mockResolvedValue(stack),
    recordFailedDeployment: vi.fn().mockResolvedValue(undefined),
  };
  const service = new ServicesService(
    repository as never,
    {} as never,
    {} as never,
    deployments as never,
    { record: vi.fn().mockResolvedValue(undefined) } as never,
    registry as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    github as never,
    {} as never,
    configSync as never,
    configStacks as never,
  );
  return { service, repository, deployments, registry, github, configSync, configStacks };
}

describe('ServicesService redeploy', () => {
  it('builds the branch head and records its commit on a new deployment', async () => {
    const { service, repository, deployments, registry, github } = build();

    await service.runAction(user, 'svc-1', 'redeploy');

    expect(github.branchHead).toHaveBeenCalledWith('org-1', 'acme/app', 'production');
    expect(repository.setSpecHash).toHaveBeenCalledWith('org-1', 'svc-1', head.sha);
    expect(deployments.create).toHaveBeenCalledWith(
      expect.objectContaining({
        trigger: DeploymentTrigger.redeploy,
        branch: 'production',
        commitSha: head.sha,
        commitMessage: 'Fix the greeting',
      }),
    );
    expect(registry.reconcileServer).toHaveBeenCalledWith('srv-1', ['svc-1']);
  });

  it('leaves a running service marked running while the new build runs', async () => {
    const { service, repository } = build();

    await service.runAction(user, 'svc-1', 'redeploy');

    expect(repository.updateStateWithCapacity).toHaveBeenCalledWith('org-1', 'svc-1', ServiceState.running);
  });

  it('marks a stopped service as starting', async () => {
    const { service, repository } = build({ state: ServiceState.stopped });

    await service.runAction(user, 'svc-1', 'redeploy');

    expect(repository.updateStateWithCapacity).toHaveBeenCalledWith('org-1', 'svc-1', ServiceState.starting);
  });

  it('still redeploys the last known commit when GitHub cannot be reached', async () => {
    const { service, repository, deployments, registry } = build({}, () =>
      Promise.reject(new Error('GitHub API 502')),
    );

    await service.runAction(user, 'svc-1', 'redeploy');

    expect(repository.setSpecHash).not.toHaveBeenCalled();
    expect(deployments.create).toHaveBeenCalledWith(
      expect.objectContaining({ trigger: DeploymentTrigger.redeploy, commitSha: undefined }),
    );
    expect(registry.reconcileServer).toHaveBeenCalled();
  });

  it('applies berth.json read at the commit it builds', async () => {
    const { service, github, configSync, deployments } = build({ configStackId: 'stack-1' });

    await service.runAction(user, 'svc-1', 'redeploy');

    expect(github.readFile).toHaveBeenCalledWith('org-1', 'acme/app', head.sha, 'berth.json');
    expect(configSync.syncStack).toHaveBeenCalledWith(expect.objectContaining({ id: 'stack-1' }), { sha: head.sha, text: '{"deploy":{"replicas":2}}' }, user);
    expect(deployments.create).toHaveBeenCalled();
  });

  it('fails the redeploy with the reason when berth.json is rejected', async () => {
    const { service, configStacks, deployments, registry } = build({ configStackId: 'stack-1' }, undefined, 'berth.json is invalid: deploy.replicas: Too big');

    await expect(service.runAction(user, 'svc-1', 'redeploy')).rejects.toThrow(/replicas/);

    expect(configStacks.recordFailedDeployment).toHaveBeenCalledWith(
      expect.objectContaining({ serviceId: 'svc-1', configPath: 'berth.json', commitSha: head.sha }),
    );
    expect(deployments.create).not.toHaveBeenCalled();
    expect(registry.reconcileServer).not.toHaveBeenCalled();
  });

  it('leaves a stopped service stopped when berth.json is rejected', async () => {
    const { service, repository } = build({ configStackId: 'stack-1', state: ServiceState.stopped }, undefined, 'berth.json is invalid');

    await expect(service.runAction(user, 'svc-1', 'redeploy')).rejects.toThrow();

    expect(repository.updateStateWithCapacity).not.toHaveBeenCalled();
  });

  it('does not ask GitHub about an image service', async () => {
    const { service, github } = build({ sourceKind: SourceKind.image, repo: null });

    await service.runAction(user, 'svc-1', 'redeploy');

    expect(github.branchHead).not.toHaveBeenCalled();
  });
});
