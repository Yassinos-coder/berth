import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveHub } from './live-hub.service';
import type { LiveClient } from '../interfaces';

function client(orgId: string, watched: string[] = []) {
  const socket = { bufferedAmount: 0, send: vi.fn(), terminate: vi.fn() };
  const identity = { userId: orgId, orgId, sessionId: 's', role: 'viewer' as const, expiresAt: Number.MAX_SAFE_INTEGER };
  return { socket, identity, watched: new Set(watched), lagging: false } satisfies LiveClient;
}

const sent = (target: ReturnType<typeof client>) => target.socket.send.mock.calls.map(([data]) => JSON.parse(data as string));

describe('LiveHub', () => {
  let hub: LiveHub;
  beforeEach(() => {
    vi.useFakeTimers();
    hub = new LiveHub({} as never);
  });
  afterEach(() => vi.useRealTimers());

  it('tells only the organisation concerned, once per burst', () => {
    const [mine, other] = [client('a'), client('b')];
    hub.add(mine);
    hub.add(other);
    hub.changed('a', 'services');
    hub.changed('a', 'services');
    hub.changed('a', 'deployments');
    vi.runAllTimers();
    expect(sent(mine)).toEqual([{ type: 'changed', entities: ['services', 'deployments'] }]);
    expect(sent(other)).toEqual([]);
  });

  it('sends log lines only to those watching that service', () => {
    const [watching, idle] = [client('a', ['svc']), client('a')];
    hub.add(watching);
    hub.add(idle);
    const line = { id: '1', ts: 1, stream: 'stdout' as const, line: 'hi' };
    hub.log('svc', line);
    vi.runAllTimers();
    expect(sent(watching)).toEqual([{ type: 'logs', serviceId: 'svc', lines: [line] }]);
    expect(sent(idle)).toEqual([]);
  });

  it('skips a slow browser, asks it to resync once it catches up, and drops a stuck one', () => {
    const slow = client('a', ['svc']);
    hub.add(slow);
    slow.socket.bufferedAmount = 2 << 20;
    hub.logsReset('svc');
    expect(slow.socket.send).not.toHaveBeenCalled();
    slow.socket.bufferedAmount = 0;
    hub.logsReset('svc');
    expect(sent(slow)).toEqual([{ type: 'resync' }, { type: 'logs-reset', serviceId: 'svc' }]);
    slow.socket.bufferedAmount = 9 << 20;
    hub.logsReset('svc');
    expect(slow.socket.terminate).toHaveBeenCalled();
    expect(hub.all()).toEqual([]);
  });
});
