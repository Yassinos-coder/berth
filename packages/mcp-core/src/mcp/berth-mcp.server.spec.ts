import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describe, expect, it, vi } from 'vitest';
import { BerthApiClient } from '../api/berth-api.client.js';
import { BerthMcpServer } from './berth-mcp.server.js';

function toolNames(scope: 'read' | 'deploy' | 'full'): string[] {
  const server = new McpServer({ name: 'test', version: '0' });
  const register = vi.spyOn(server, 'registerTool');
  new BerthMcpServer(new BerthApiClient({ url: 'http://x', token: 'brth_t' }), scope).register(server);
  return register.mock.calls.map((call) => call[0]);
}

describe('BerthMcpServer scopes', () => {
  it('hides every mutating tool from a read-only grant', () => {
    const names = toolNames('read');
    expect(names).toContain('list_services');
    for (const hidden of ['restart_service', 'redeploy_service', 'start_service', 'stop_service', 'rollback_deployment']) {
      expect(names).not.toContain(hidden);
    }
  });

  it('advertises the mutating tools for deploy and full grants', () => {
    for (const scope of ['deploy', 'full'] as const) {
      expect(toolNames(scope)).toEqual(expect.arrayContaining(['restart_service', 'rollback_deployment']));
    }
  });
});
