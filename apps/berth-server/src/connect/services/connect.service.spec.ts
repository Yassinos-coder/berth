import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { ConnectRequest } from '@prisma/client';
import { ConnectService } from './connect.service';
import { ApiTokenGenerator } from '../../api-tokens/utils/api-token.util';

function setup() {
  const rows = new Map<string, ConnectRequest>();
  const repository = {
    deleteExpiredBefore: vi.fn().mockResolvedValue(undefined),
    create: vi.fn(async (data) => {
      const row = { id: `r${rows.size}`, status: 'pending', orgId: null, userId: null, grantedScope: null, grantedDays: null, createdAt: new Date(), ...data } as ConnectRequest;
      rows.set(row.id, row);
      return row;
    }),
    findByUserCodeHash: vi.fn(async (hash: string) => [...rows.values()].find((r) => r.userCodeHash === hash) ?? null),
    findByDeviceSecretHash: vi.fn(async (hash: string) => [...rows.values()].find((r) => r.deviceSecretHash === hash) ?? null),
    approve: vi.fn(async (id: string, grant) => {
      const row = rows.get(id)!;
      if (row.status !== 'pending') return false;
      Object.assign(row, { status: 'approved', orgId: grant.orgId, userId: grant.userId, grantedScope: grant.scope, grantedDays: grant.days });
      return true;
    }),
    deny: vi.fn(async (id: string) => { rows.get(id)!.status = 'denied'; return true; }),
    consume: vi.fn(async (id: string) => {
      const row = rows.get(id)!;
      if (row.status !== 'approved') return false;
      row.status = 'consumed';
      return true;
    }),
  };
  const apiTokens = { issue: vi.fn().mockResolvedValue({ token: 'brth_minted' }) };
  const service = new ConnectService(repository as never, apiTokens as never);
  return { service, rows, apiTokens };
}

const user = { id: 'u1', orgId: 'o1', role: 'admin' as const };

describe('ConnectService', () => {
  it('stores only hashes of the code and the device secret', async () => {
    const { service, rows } = setup();
    const start = await service.start({ client: 'cli' });
    const row = [...rows.values()][0];
    expect(row.userCodeHash).toBe(ApiTokenGenerator.hash(start.userCode));
    expect(JSON.stringify(row)).not.toContain(start.deviceSecret);
  });

  it('keeps polling pending until approved, then hands the token out exactly once', async () => {
    const { service, apiTokens } = setup();
    const start = await service.start({ client: 'cli', scope: 'deploy' });
    await expect(service.poll(start.deviceSecret)).resolves.toEqual({ status: 'pending' });

    await service.approve(user, { code: start.userCode.toLowerCase(), scope: 'read' });
    await expect(service.poll(start.deviceSecret)).resolves.toEqual({ status: 'approved', token: 'brth_minted', scope: 'read' });
    expect(apiTokens.issue).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1', orgId: 'o1', scope: 'read', kind: 'connect' }));

    await expect(service.poll(start.deviceSecret)).resolves.toEqual({ status: 'expired' });
    expect(apiTokens.issue).toHaveBeenCalledTimes(1);
  });

  it('reports a denial and cannot be approved afterwards', async () => {
    const { service } = setup();
    const start = await service.start({ client: 'cli' });
    await service.deny(start.userCode);
    await expect(service.poll(start.deviceSecret)).resolves.toEqual({ status: 'denied' });
    await expect(service.approve(user, { code: start.userCode, scope: 'full' })).rejects.toThrow(NotFoundException);
  });

  it('treats an expired request as gone', async () => {
    const { service, rows } = setup();
    const start = await service.start({ client: 'cli' });
    [...rows.values()][0].expiresAt = new Date(Date.now() - 1000);
    await expect(service.poll(start.deviceSecret)).resolves.toEqual({ status: 'expired' });
    await expect(service.describe(start.userCode)).rejects.toThrow(NotFoundException);
  });

  it('answers an unknown device secret like an expired one', async () => {
    const { service } = setup();
    await expect(service.poll('x'.repeat(30))).resolves.toEqual({ status: 'expired' });
  });
});
