import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { BerthMcpServer } from '@berth/mcp-core';
import type { BerthApiClient } from '@berth/mcp-core';
import pkg from '../../package.json' with { type: 'json' };

export async function serveStdio(api: BerthApiClient): Promise<void> {
  const server = new McpServer({ name: 'berth', version: pkg.version });
  new BerthMcpServer(api).register(server);
  await server.connect(new StdioServerTransport());
}
