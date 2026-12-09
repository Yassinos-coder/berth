import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ServiceState, SourceKind } from '@prisma/client';
import { ServicesService } from './services.service';

const user = { id: 'user-1', orgId: 'org-1' } as never;

function build(sourceKind: SourceKind) {
  const stored = {
    id: 'svc-1',
    orgId: 'org-1',
    serverId: 'srv-1',
    name: 'db',
    state: ServiceState.running,
    sourceKind,
    image: 'postgres',
    tag: '16-alpine',
    deployStrategy: 'rolling',
    replicas: 1,
    replicaPolicy: null,
  };
  const repository = {
    findById: vi.fn().mockResolvedValue(stored),
    updateBuildConfig: vi.fn().mockResolvedValue({ status: 'ok', value: { ...stored, tag: '18-alpine' } }),
  };
  const service = new ServicesService(
    repository as never,
    {} as never,
    {} as never,
    {} as never,
    { record: vi.fn().mockResolvedValue(undefined) } as never,
    { reconcileServer: vi.fn() } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  // The config-override lookup is irrelevant here; hand the stored row straight back.
  (service as unknown as { withConfigOverrides: (value: unknown) => unknown }).withConfigOverrides = (value) => value;
  return { service, repository };
}

describe('ServicesService image updates', () => {
  it('passes a new image tag to an image-source service', async () => {
    const { service, repository } = build(SourceKind.image);
    await service.updateSettings(user, 'svc-1', { tag: '18-alpine' });
    expect(repository.updateBuildConfig).toHaveBeenCalledWith(
      'org-1',
      'svc-1',
      expect.objectContaining({ tag: '18-alpine', image: undefined }),
    );
  });

  it('refuses an image or tag change on a git-source service', async () => {
    const { service, repository } = build(SourceKind.git);
    await expect(service.updateSettings(user, 'svc-1', { tag: '18-alpine' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(repository.updateBuildConfig).not.toHaveBeenCalled();
  });
});
