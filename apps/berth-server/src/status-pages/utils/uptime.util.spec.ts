import { describe, expect, it } from 'vitest';
import { UptimeUtil } from './uptime.util';

const row = (upMinutes: number, downMinutes: number) => ({ day: new Date('2026-12-23T00:00:00Z'), upMinutes, downMinutes });

describe('UptimeUtil', () => {
  it('weighs every measured minute the same, whatever day it fell on', () => {
    expect(UptimeUtil.percent([row(1439, 1), row(1, 0)])).toBe(99.93);
  });

  it('has no percentage before anything was measured', () => {
    expect(UptimeUtil.percent([])).toBeNull();
  });

  it('never rounds downtime up to 100', () => {
    expect(UptimeUtil.percent([row(100_000, 1)])).toBe(99.99);
  });

  it('starts the 90 days at midnight UTC', () => {
    expect(UptimeUtil.firstDay(new Date('2026-12-24T15:30:00Z')).toISOString()).toBe('2026-09-26T00:00:00.000Z');
  });
});
