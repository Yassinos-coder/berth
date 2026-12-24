import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { LiveGatewayService } from './live-gateway.service';
import { LiveHub } from '../services/live-hub.service';

const identity = { userId: 'u1', orgId: 'org1', sessionId: 's1', role: 'viewer', expiresAt: Number.MAX_SAFE_INTEGER };

describe('LiveGatewayService', () => {
  let server: Server;
  let gateway: LiveGatewayService;
  let hub: LiveHub;
  let origin: string;
  const auth = { authenticate: vi.fn(), current: vi.fn() };
  const prisma = { service: { findFirst: vi.fn() } };

  beforeEach(async () => {
    auth.authenticate.mockImplementation(async (token: string) => (token === 'good' ? { ...identity } : null));
    auth.current.mockResolvedValue({ ...identity });
    prisma.service.findFirst.mockImplementation(async ({ where }) => (where.id === 'mine' && where.orgId === 'org1' ? { id: 'mine' } : null));
    server = createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    hub = new LiveHub(prisma as never);
    gateway = new LiveGatewayService(
      { httpAdapter: { getHttpServer: () => server } } as never,
      { get: () => 'http://localhost:3000' } as never,
      auth as never,
      hub,
      prisma as never,
    );
    gateway.onApplicationBootstrap();
  });

  afterEach(() => {
    gateway.onApplicationShutdown();
    server.close();
  });

  const open = (headers: Record<string, string>) =>
    new Promise<{ status: number; ws?: WebSocket }>((resolve) => {
      const ws = new WebSocket(`${origin.replace('http', 'ws')}/api/live`, { headers });
      ws.on('open', () => resolve({ status: 101, ws }));
      ws.on('unexpected-response', (_request, response) => resolve({ status: response.statusCode ?? 0 }));
      ws.on('error', () => undefined);
    });

  it('refuses another origin even with a valid cookie', async () => {
    expect((await open({ cookie: 'berth_session=good', origin: 'https://evil.example' })).status).toBe(403);
  });

  it('refuses a missing or bad sign-in', async () => {
    expect((await open({ origin })).status).toBe(401);
    expect((await open({ cookie: 'berth_session=bad', origin })).status).toBe(401);
  });

  it('drops an upgrade no gateway serves instead of leaving it open', async () => {
    const ws = new WebSocket(`${origin.replace('http', 'ws')}/api/services/%/exec`);
    await new Promise<void>((resolve) => ws.on('error', () => resolve()));
  });

  it('watches only services of the caller organisation', async () => {
    const { ws } = await open({ cookie: 'berth_session=good', origin });
    ws!.send(JSON.stringify({ type: 'watch', serviceId: 'theirs' }));
    ws!.send(JSON.stringify({ type: 'watch', serviceId: 'mine' }));
    await vi.waitFor(() => expect([...hub.all()[0].watched]).toEqual(['mine']));
    ws!.close();
  });

  it('closes the socket once the session is revoked', async () => {
    const { ws } = await open({ cookie: 'berth_session=good', origin });
    const closed = new Promise<number>((resolve) => ws!.on('close', resolve));
    auth.current.mockResolvedValue(null);
    await gateway.revalidate('org1');
    expect(await closed).toBe(1008);
    expect(hub.all()).toEqual([]);
  });

  it('closes a socket that sends an oversized message', async () => {
    const { ws } = await open({ cookie: 'berth_session=good', origin });
    const closed = new Promise<number>((resolve) => ws!.on('close', resolve));
    ws!.send('x'.repeat(5000));
    expect(await closed).toBe(1009);
  });
});
