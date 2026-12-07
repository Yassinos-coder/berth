import { describe, expect, it, vi } from 'vitest';
import { DeploymentTrigger, ServiceState, SourceKind } from '@prisma/client';
import { ServicesService } from './services.service';

const user = { id: 'user-1', orgId: 'org-1' } as never;
const head = { sha: 'b'.repeat(40), message: 'Fix the greeting', author: 'dev' };

function build(
  overrides: Record<string, unknown> = {},
  branchHead: () => Promise<unknown> = () => Promise.resolve(head),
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
  const github = { branchHead: vi.fn(branchHead) };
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
  );
  return { service, repository, deployments, registry, github };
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

  it('does not ask GitHub about an image service', async () => {
    const { service, github } = build({ sourceKind: SourceKind.image, repo: null });

    await service.runAction(user, 'svc-1', 'redeploy');

    expect(github.branchHead).not.toHaveBeenCalled();
  });
});
