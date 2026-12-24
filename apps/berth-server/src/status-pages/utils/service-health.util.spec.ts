import { describe, expect, it } from 'vitest';
import { ServiceHealthUtil } from './service-health.util';

describe('ServiceHealthUtil', () => {
  it('reads a stopped, crashed or unreachable service as an outage', () => {
    expect(ServiceHealthUtil.of('crashed', 'online')).toBe('outage');
    expect(ServiceHealthUtil.of('stopped', 'online')).toBe('outage');
    expect(ServiceHealthUtil.of('running', 'offline')).toBe('outage');
  });

  it('keeps a service that is redeploying operational', () => {
    expect(ServiceHealthUtil.of('building', 'online')).toBe('operational');
    expect(ServiceHealthUtil.of('starting', 'online')).toBe('operational');
  });

  it('reads a failing health check as degraded', () => {
    expect(ServiceHealthUtil.of('unhealthy', 'online')).toBe('degraded');
  });

  it('lets an open incident outweigh services that look fine', () => {
    expect(ServiceHealthUtil.overall(['operational'], ['critical'])).toBe('outage');
    expect(ServiceHealthUtil.overall(['operational'], ['minor'])).toBe('degraded');
    expect(ServiceHealthUtil.overall(['operational'], ['maintenance'])).toBe('maintenance');
    expect(ServiceHealthUtil.overall(['operational'], [])).toBe('operational');
  });

  it('calls it an outage only when every service is down', () => {
    expect(ServiceHealthUtil.overall(['outage', 'outage'], [])).toBe('outage');
    expect(ServiceHealthUtil.overall(['outage', 'operational'], [])).toBe('degraded');
    expect(ServiceHealthUtil.overall([], [])).toBe('operational');
  });
});
