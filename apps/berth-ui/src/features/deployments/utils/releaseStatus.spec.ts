import { describe, expect, it } from 'vitest';
import type { Deployment } from '@/interfaces';
import { ReleaseStatus } from './releaseStatus';

const deployment = (id: string, status: Deployment['status']) => ({ id, status }) as Deployment;

describe('ReleaseStatus', () => {
  const list = [deployment('c', 'building'), deployment('b', 'live'), deployment('a', 'live')];

  it('treats the newest live deployment as the current release', () => {
    expect(ReleaseStatus.currentId(list)).toBe('b');
    expect(ReleaseStatus.currentId([deployment('x', 'failed')])).toBeUndefined();
  });

  it('shows the service state for the current release, so a crash is never shown as Live', () => {
    expect(ReleaseStatus.signal(list[1], 'b', 'crashed')).toEqual({ source: 'service', state: 'crashed' });
  });

  it('keeps the recorded outcome for older and in-flight deployments', () => {
    expect(ReleaseStatus.signal(list[2], 'b', 'crashed')).toEqual({ source: 'deployment', status: 'live' });
    expect(ReleaseStatus.signal(list[0], 'b', 'crashed')).toEqual({ source: 'deployment', status: 'building' });
  });

  it('falls back to the deployment status when the service state is unknown', () => {
    expect(ReleaseStatus.signal(list[1], 'b', undefined)).toEqual({ source: 'deployment', status: 'live' });
  });
});
