import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { McpController } from './mcp.controller';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { McpService } from './mcp.service';

let app: NestExpressApplication;
let base = '';
let scope: 'read' | 'full' = 'full';

beforeAll(async () => {
  const apiTokens = {
    resolveForAuth: vi.fn(async (token: string) => (token === 'brth_good' ? { scope, role: 'owner' } : null)),
  };
  const oauth = { challenge: vi.fn().mockResolvedValue('Bearer resource_metadata="https://panel.example.com/.well-known/oauth-protected-resource/api/mcp"') };
  const service = new McpService(apiTokens as never, oauth as never, { get: () => 'secret' } as never);
  @Module({ controllers: [McpController], providers: [{ provide: McpService, useValue: service }] })
  class TestModule {}
  app = await NestFactory.create<NestExpressApplication>(TestModule, { logger: false });
  app.setGlobalPrefix('api');
  await app.listen(0);
  base = `http://127.0.0.1:${((app.getHttpServer() as { address(): AddressInfo }).address()).port}/api/mcp`;
});

afterAll(async () => app.close());

const rpc = (token: string | null, method: string, params: unknown = {}) =>
  fetch(base, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });

describe('remote MCP endpoint', () => {
  it('answers 401 with a discovery header when there is no token', async () => {
    const res = await rpc(null, 'tools/list');
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain('resource_metadata=');
  });

  it('rejects an unknown token', async () => {
    expect((await rpc('brth_bad', 'tools/list')).status).toBe(401);
  });

  it('lists every tool for a full grant', async () => {
    scope = 'full';
    const body = (await (await rpc('brth_good', 'tools/list')).json()) as { result: { tools: { name: string }[] } };
    const names = body.result.tools.map((tool) => tool.name);
    expect(names).toEqual(expect.arrayContaining(['list_services', 'restart_service', 'rollback_deployment']));
  });

  it('hides mutating tools from a read-only grant', async () => {
    scope = 'read';
    const body = (await (await rpc('brth_good', 'tools/list')).json()) as { result: { tools: { name: string }[] } };
    const names = body.result.tools.map((tool) => tool.name);
    expect(names).toContain('list_services');
    expect(names).not.toContain('restart_service');
  });
});
