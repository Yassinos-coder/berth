import { describe, expect, it, vi } from 'vitest';
import { Role } from '@prisma/client';
import { TeamService } from './team.service';

function setup() {
  const member = { id: 'u2', orgId: 'o1', role: Role.admin, email: 'a@b.co', name: 'a', status: 'active', createdAt: new Date(), lastActiveAt: new Date() };
  const repository = {
    findInOrg: vi.fn().mockResolvedValue(member),
    updateRole: vi.fn().mockResolvedValue({ ...member, role: Role.viewer }),
  };
  const sessions = { deleteAll: vi.fn().mockResolvedValue(1) };
  const service = new TeamService(repository as never, {} as never, {} as never, sessions as never);
  return { service, sessions };
}

describe('TeamService.updateRole', () => {
  // The role travels inside the session token, so an old session keeps the old role.
  it('signs the member out so the new role applies at once', async () => {
    const { service, sessions } = setup();
    await service.updateRole({ id: 'u1', orgId: 'o1', role: Role.owner }, 'u2', Role.viewer);
    expect(sessions.deleteAll).toHaveBeenCalledWith('u2');
  });
});
