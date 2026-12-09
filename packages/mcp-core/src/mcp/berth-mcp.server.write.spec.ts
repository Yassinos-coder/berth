import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describe, expect, it, vi } from 'vitest';
import type { BerthApiClient } from '../api/berth-api.client.js';
import type { McpScope } from '../interfaces.js';
import { BerthMcpServer } from './berth-mcp.server.js';

type Handler = (args: Record<string, unknown>) => Promise<{ isError?: boolean; content: { text: string }[] }>;

function setup(scope: McpScope = 'full') {
  const api = {
    findService: vi.fn().mockResolvedValue({ id: 'svc-1', name: 'Postgres' }),
    env: vi.fn().mockResolvedValue([
      { key: 'POSTGRES_USER', value: 'berth', isSecret: false },
      { key: 'POSTGRES_PASSWORD', value: 'real-secret', isSecret: true },
    ]),
    setEnv: vi.fn().mockResolvedValue([]),
    createService: vi.fn().mockResolvedValue({ id: 'svc-2', name: 'db' }),
    updateService: vi.fn().mockResolvedValue({ id: 'svc-1' }),
    deleteService: vi.fn().mockResolvedValue(undefined),
    createProxyHost: vi.fn().mockResolvedValue({ id: 'ph-1' }),
    updateProxyHost: vi.fn().mockResolvedValue({ id: 'ph-1' }),
    deleteProxyHost: vi.fn().mockResolvedValue(undefined),
    findServer: vi.fn().mockResolvedValue({ id: 'srv-1', name: 'vps' }),
    findProxyHost: vi.fn().mockResolvedValue({ id: 'ph-1', domain: 'app.example.com', path: '/' }),
    enrollServer: vi.fn().mockResolvedValue({ token: 't', installCommand: 'curl x', expiresAt: 'soon' }),
  };
  const handlers = new Map<string, Handler>();
  const server = new McpServer({ name: 'test', version: '0' });
  vi.spyOn(server, 'registerTool').mockImplementation(((name: string, _config: unknown, handler: Handler) => {
    handlers.set(name, handler);
  }) as never);
  new BerthMcpServer(api as unknown as BerthApiClient, scope).register(server);
  return { api, handlers, call: (name: string, args: Record<string, unknown>) => handlers.get(name)!(args) };
}

describe('BerthMcpServer write tools', () => {
  it('hides every new write tool from a read-only grant', () => {
    const { handlers } = setup('read');
    for (const name of [
      'create_service',
      'update_service',
      'delete_service',
      'set_env',
      'create_proxy_host',
      'update_proxy_host',
      'delete_proxy_host',
      'enroll_server',
    ]) {
      expect(handlers.has(name), name).toBe(false);
    }
    expect(handlers.has('list_templates')).toBe(true);
  });

  it('keeps server enrollment off a deploy grant because it needs an admin', () => {
    expect(setup('deploy').handlers.has('enroll_server')).toBe(false);
    expect(setup('deploy').handlers.has('create_service')).toBe(true);
    expect(setup('full').handlers.has('enroll_server')).toBe(true);
  });

  it('sets and removes variables without clobbering existing secret values', async () => {
    const { api, call } = setup();
    await call('set_env', { service: 'Postgres', set: { PGDATA: '/var/lib/postgresql/data' }, unset: ['POSTGRES_USER'] });
    expect(api.setEnv).toHaveBeenCalledWith('svc-1', [
      { key: 'POSTGRES_PASSWORD', value: 'real-secret', isSecret: true },
      { key: 'PGDATA', value: '/var/lib/postgresql/data', isSecret: false },
    ]);
  });

  it('marks listed keys as secret and overwrites an existing value in place', async () => {
    const { api, call } = setup();
    await call('set_env', { service: 'Postgres', set: { POSTGRES_USER: 'admin', API_KEY: 'k' }, secret: ['API_KEY'] });
    expect(api.setEnv).toHaveBeenCalledWith('svc-1', [
      { key: 'POSTGRES_USER', value: 'admin', isSecret: false },
      { key: 'POSTGRES_PASSWORD', value: 'real-secret', isSecret: true },
      { key: 'API_KEY', value: 'k', isSecret: true },
    ]);
  });

  it('never echoes secret values back in the set_env result', async () => {
    const { api, call } = setup();
    api.setEnv.mockResolvedValue([{ key: 'POSTGRES_PASSWORD', value: 'real-secret', isSecret: true }]);
    const result = await call('set_env', { service: 'Postgres', set: { A: '1' } });
    expect(result.content[0]!.text).not.toContain('real-secret');
  });

  it('refuses to delete a service unless confirmed', async () => {
    const { api, call } = setup();
    const result = await call('delete_service', { service: 'Postgres' });
    expect(api.deleteService).not.toHaveBeenCalled();
    expect(result.isError ?? false).toBe(true);
  });

  it('deletes a confirmed service by resolved id', async () => {
    const { api, call } = setup();
    await call('delete_service', { service: 'Postgres', confirm: true });
    expect(api.deleteService).toHaveBeenCalledWith('svc-1');
  });

  it('creates a proxy host for a named service', async () => {
    const { api, call } = setup();
    await call('create_proxy_host', { domain: 'app.example.com', path: '/api', service: 'Postgres', targetPort: 3000 });
    expect(api.createProxyHost).toHaveBeenCalledWith({
      domain: 'app.example.com',
      path: '/api',
      serviceId: 'svc-1',
      targetPort: 3000,
    });
  });

  it('updates a proxy host found by domain and path', async () => {
    const { api, call } = setup();
    await call('update_proxy_host', { domain: 'app.example.com', path: '/', targetPort: 8080 });
    expect(api.updateProxyHost).toHaveBeenCalledWith('ph-1', { targetPort: 8080 });
  });

  it('refuses to delete a proxy host unless confirmed', async () => {
    const { api, call } = setup();
    await call('delete_proxy_host', { domain: 'app.example.com', path: '/' });
    expect(api.deleteProxyHost).not.toHaveBeenCalled();
    await call('delete_proxy_host', { domain: 'app.example.com', path: '/', confirm: true });
    expect(api.deleteProxyHost).toHaveBeenCalledWith('ph-1');
  });

  it('creates a database from a template with a version, default resources and secret env', async () => {
    const { api, call } = setup();
    await call('create_service', {
      name: 'db',
      server: 'vps',
      kind: 'database',
      template: 'postgres',
      templateTag: '18-alpine',
      env: { A: '1', B: '2' },
      secretEnv: ['B'],
    });
    expect(api.createService).toHaveBeenCalledWith({
      name: 'db',
      kind: 'database',
      template: 'postgres',
      templateTag: '18-alpine',
      serverId: 'srv-1',
      environmentId: undefined,
      resources: { cpuCores: 0.5, memoryMb: 512 },
      env: [
        { key: 'A', value: '1', isSecret: false },
        { key: 'B', value: '2', isSecret: true },
      ],
    });
  });

  it('updates a service image tag through the API client', async () => {
    const { api, call } = setup();
    await call('update_service', { service: 'Postgres', tag: '18-alpine' });
    expect(api.updateService).toHaveBeenCalledWith('svc-1', { tag: '18-alpine' });
  });
});
