import { describe, expect, it } from 'vitest';
import { UptimeUtil } from './uptime.util';

const NOW = new Date('2026-12-24T15:30:00Z');

describe('UptimeUtil', () => {
  it('returns one slot per day, oldest first, with gaps left empty', () => {
    const history = UptimeUtil.history([{ day: new Date('2026-12-23T00:00:00Z'), upMinutes: 1439, downMinutes: 1 }], NOW);

    expect(history.days).toHaveLength(90);
    expect(history.days.at(-1)).toEqual({ day: '2026-12-24', percent: null });
    expect(history.days.at(-2)).toEqual({ day: '2026-12-23', percent: 99.93 });
    expect(history.percent).toBe(99.93);
  });

  it('has no percentage before anything was measured', () => {
    expect(UptimeUtil.history([], NOW).percent).toBeNull();
  });

  it('never rounds a day with downtime up to 100', () => {
    const history = UptimeUtil.history([{ day: new Date('2026-12-24T00:00:00Z'), upMinutes: 100_000, downMinutes: 1 }], NOW);

    expect(history.percent).toBe(99.99);
  });
});
