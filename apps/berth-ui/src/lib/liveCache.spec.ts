import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { LiveCache } from './liveCache';

const line = (id: string) => ({ id, ts: 1, stream: 'stdout' as const, line: id });

function seeded(...keys: unknown[][]) {
  const client = new QueryClient();
  for (const key of keys) client.setQueryData(key, []);
  return client;
}

const stale = (client: QueryClient, key: unknown[]) => client.getQueryState(key)?.isInvalidated;

describe('LiveCache', () => {
  it('refetches service records on a change without touching their variables or logs', () => {
    const client = seeded(['services'], ['services', 'a'], ['services', 'a', 'env'], ['services', 'a', 'logs'], ['team']);
    LiveCache.apply(client, { type: 'changed', entities: ['services'] });
    expect(stale(client, ['services'])).toBe(true);
    expect(stale(client, ['services', 'a'])).toBe(true);
    expect(stale(client, ['services', 'a', 'env'])).toBe(false);
    expect(stale(client, ['services', 'a', 'logs'])).toBe(false);
    expect(stale(client, ['team'])).toBe(false);
  });

  it('appends pushed log lines once and only to logs already loaded', () => {
    const client = new QueryClient();
    LiveCache.apply(client, { type: 'logs', serviceId: 'a', lines: [line('1')] });
    expect(client.getQueryData(['services', 'a', 'logs'])).toBeUndefined();

    client.setQueryData(['services', 'a', 'logs'], [line('1')]);
    LiveCache.apply(client, { type: 'logs', serviceId: 'a', lines: [line('1'), line('2')] });
    expect(client.getQueryData(['services', 'a', 'logs'])).toEqual([line('1'), line('2')]);
  });
});
