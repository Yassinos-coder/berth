import { describe, expect, it, vi } from 'vitest';
import { ServersService } from './servers.service';

function setup() {
  const repository = {
    regenerateBootstrap: vi.fn().mockResolvedValue({ name: 'vps' }),
    delete: vi.fn().mockResolvedValue(true),
  };
  const activity = { record: vi.fn() };
  const config = { get: () => '' };
  const ca = { caFingerprint: () => 'AA' };
  const agents = { disconnect: vi.fn() };
  const service = new ServersService(
    repository as never, activity as never, config as never, ca as never, agents as never,
  );
  return { service, repository, agents };
}

describe('ServersService revocation', () => {
  // The certificate is only checked when an agent connects, so an open channel must be cut.
  it('cuts the live channel on re-enroll', async () => {
    const { service, agents } = setup();
    await service.reenroll({ id: 'u', orgId: 'o', role: 'admin' }, 's1');
    expect(agents.disconnect).toHaveBeenCalledWith('s1');
  });

  it('cuts the live channel on delete, only for a server of this organization', async () => {
    const { service, repository, agents } = setup();
    await service.remove('o', 's1');
    expect(agents.disconnect).toHaveBeenCalledWith('s1');

    agents.disconnect.mockClear();
    repository.delete.mockResolvedValue(false);
    await expect(service.remove('o', 'other')).rejects.toThrow('Server not found');
    expect(agents.disconnect).not.toHaveBeenCalled();
  });
});
