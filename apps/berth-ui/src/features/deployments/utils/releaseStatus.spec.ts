import { describe, expect, it } from 'vitest';
import type { Deployment } from '@/interfaces';
import { ReleaseStatus } from './releaseStatus';

const deployment = (id: string, status: Deployment['status'], serviceId = 'svc') =>
  ({ id, status, serviceId }) as Deployment;

describe('ReleaseStatus', () => {
  const list = [deployment('c', 'building'), deployment('b', 'live'), deployment('a', 'live')];
  const current = ReleaseStatus.currentIds(list);

  it('treats the newest live deployment as the current release', () => {
    expect([...current]).toEqual(['b']);
    expect(ReleaseStatus.currentIds([deployment('x', 'failed')]).size).toBe(0);
  });

  it('finds the current release of each service in a mixed list', () => {
    const mixed = [deployment('b2', 'live', 'two'), deployment('a2', 'live', 'one'), deployment('a1', 'live', 'one')];
    expect([...ReleaseStatus.currentIds(mixed)]).toEqual(['b2', 'a2']);
  });

  it('shows the service state for the current release, so a crash is never shown as Live', () => {
    expect(ReleaseStatus.signal(list[1], current, 'crashed')).toEqual({ source: 'service', state: 'crashed' });
  });

  it('marks an older release that went live as replaced', () => {
    expect(ReleaseStatus.signal(list[2], current, 'running')).toEqual({ source: 'replaced' });
  });

  it('keeps the recorded outcome for in-flight and failed deployments', () => {
    expect(ReleaseStatus.signal(list[0], current, 'running')).toEqual({ source: 'deployment', status: 'building' });
    expect(ReleaseStatus.signal(deployment('f', 'failed'), current, 'running')).toEqual({
      source: 'deployment',
      status: 'failed',
    });
  });

  it('falls back to the deployment status when the service state is unknown', () => {
    expect(ReleaseStatus.signal(list[1], current, undefined)).toEqual({ source: 'deployment', status: 'live' });
  });

  it('names a row without a commit after what started it', () => {
    expect(ReleaseStatus.untrackedLabel('manual')).toBe('First deploy');
    expect(ReleaseStatus.untrackedLabel('redeploy')).toBe('Redeploy of the last build');
  });
});
