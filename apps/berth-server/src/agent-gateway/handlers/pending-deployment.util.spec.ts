import { describe, expect, it } from 'vitest';
import { PendingDeployment } from './pending-deployment.util';

const OLD = 'a'.repeat(40);
const NEW = 'b'.repeat(40);

describe('PendingDeployment.pick', () => {
  const pushed = { id: 'push', commitSha: NEW };
  const earlier = { id: 'earlier', commitSha: OLD };

  it('settles the row for the commit the agent built, not the newest one', () => {
    expect(PendingDeployment.pick([pushed, earlier], OLD)).toBe(earlier);
  });

  it('settles the build in progress, not a redeploy waiting behind it', () => {
    const waiting = { id: 'redeploy', commitSha: OLD, status: 'queued' };
    const building = { id: 'push', commitSha: OLD, status: 'building' };
    expect(PendingDeployment.pick([waiting, building], OLD)).toBe(building);
  });

  it('settles nothing when no row asked for that commit', () => {
    expect(PendingDeployment.pick([pushed], OLD)).toBeUndefined();
  });

  it('falls back to a row that recorded no commit', () => {
    const untracked = { id: 'redeploy', commitSha: null };
    expect(PendingDeployment.pick([pushed, untracked], OLD)).toBe(untracked);
  });

  it('keeps settling the newest row when the agent reports no revision', () => {
    expect(PendingDeployment.pick([pushed, earlier])).toBe(pushed);
  });
});
