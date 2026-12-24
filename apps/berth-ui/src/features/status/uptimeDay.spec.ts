import { describe, expect, it } from 'vitest';
import { UptimeDayUtil } from '@/features/status/uptimeDay';
import type { PublicIncident } from '@/interfaces/status';

const incident = (patch: Partial<PublicIncident>): PublicIncident => ({
  id: 'i1',
  title: 'Errors',
  status: 'resolved',
  impact: 'minor',
  services: ['API'],
  serviceIds: ['api'],
  createdAt: '2026-12-10T22:00:00Z',
  resolvedAt: '2026-12-12T01:00:00Z',
  updates: [],
  ...patch,
});

describe('UptimeDayUtil', () => {
  it('puts an incident on every day it was open, for the services it names', () => {
    const list = [incident({})];

    expect(UptimeDayUtil.incidentsOn('2026-12-11', 'api', list)).toHaveLength(1);
    expect(UptimeDayUtil.incidentsOn('2026-12-12', 'api', list)).toHaveLength(1);
    expect(UptimeDayUtil.incidentsOn('2026-12-13', 'api', list)).toHaveLength(0);
    expect(UptimeDayUtil.incidentsOn('2026-12-11', 'web', list)).toHaveLength(0);
  });

  it('counts an incident that names no service against all of them', () => {
    expect(UptimeDayUtil.incidentsOn('2026-12-11', 'web', [incident({ serviceIds: null })])).toHaveLength(1);
  });

  it('takes the worst of the measured downtime and the reported incidents', () => {
    expect(UptimeDayUtil.level(100, [])).toBe('good');
    expect(UptimeDayUtil.level(100, [incident({})])).toBe('warning');
    expect(UptimeDayUtil.level(100, [incident({ impact: 'major' })])).toBe('bad');
    expect(UptimeDayUtil.level(99.5, [])).toBe('warning');
    expect(UptimeDayUtil.level(80, [incident({})])).toBe('bad');
    expect(UptimeDayUtil.level(null, [])).toBe('none');
    expect(UptimeDayUtil.level(null, [incident({ impact: 'maintenance' })])).toBe('warning');
  });
});
