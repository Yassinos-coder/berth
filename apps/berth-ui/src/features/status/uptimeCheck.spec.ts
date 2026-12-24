import { describe, expect, it } from 'vitest';
import { UptimeCheckUtil } from '@/features/status/uptimeCheck';
import type { PublicIncident } from '@/interfaces/status';

const incident = (patch: Partial<PublicIncident>): PublicIncident => ({
  id: 'i1',
  title: 'Errors',
  status: 'resolved',
  impact: 'minor',
  services: ['API'],
  serviceIds: ['api'],
  createdAt: '2026-12-24T10:00:00Z',
  resolvedAt: '2026-12-24T10:30:00Z',
  updates: [],
  ...patch,
});

describe('UptimeCheckUtil', () => {
  it('puts an incident on the checks made while it was open, for the services it names', () => {
    const list = [incident({})];

    expect(UptimeCheckUtil.incidentsAt('2026-12-24T09:59:00Z', 'api', list)).toHaveLength(0);
    expect(UptimeCheckUtil.incidentsAt('2026-12-24T10:15:00Z', 'api', list)).toHaveLength(1);
    expect(UptimeCheckUtil.incidentsAt('2026-12-24T10:31:00Z', 'api', list)).toHaveLength(0);
    expect(UptimeCheckUtil.incidentsAt('2026-12-24T10:15:00Z', 'web', list)).toHaveLength(0);
  });

  it('counts an incident that names no service against all of them', () => {
    expect(UptimeCheckUtil.incidentsAt('2026-12-24T10:15:00Z', 'web', [incident({ serviceIds: null })])).toHaveLength(1);
  });

  it('takes the worse of what was measured and what was reported', () => {
    expect(UptimeCheckUtil.level('operational', [])).toBe('good');
    expect(UptimeCheckUtil.level('operational', [incident({})])).toBe('warning');
    expect(UptimeCheckUtil.level('operational', [incident({ impact: 'critical' })])).toBe('bad');
    expect(UptimeCheckUtil.level('outage', [incident({})])).toBe('bad');
    expect(UptimeCheckUtil.level(undefined, [])).toBe('none');
  });
});
