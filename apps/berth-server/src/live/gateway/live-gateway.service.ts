import { Injectable, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import { PrismaService } from '../../prisma/prisma.service';
import {
  HEARTBEAT_MS,
  LIVE_PATH,
  MAX_CLIENT_MESSAGE_BYTES,
  MAX_MESSAGES_PER_WINDOW,
  MAX_SOCKETS,
  MAX_SOCKETS_PER_USER,
  MAX_WATCHED_SERVICES,
  MESSAGE_WINDOW_MS,
} from '../constants/live.constants';
import type { LiveClient, LiveServerMessage, SocketIdentity } from '../interfaces';
import { LiveHub } from '../services/live-hub.service';
import { SocketAuthService } from '../services/socket-auth.service';
import { ExecRequestValidator } from '../../agent-gateway/validators/exec-request.validator';
import { ClientMessageValidator } from '../validators/client-message.validator';
import { SocketCredentialValidator } from '../validators/socket-credential.validator';
import { SocketOriginValidator } from '../validators/socket-origin.validator';

/** The dashboard's live channel: cookie sign-in, same origin, read-only. */
@Injectable()
export class LiveGatewayService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: MAX_CLIENT_MESSAGE_BYTES });
  private readonly alive = new WeakSet<WebSocket>();
  private readonly sockets = new Map<LiveClient, WebSocket>();
  private heartbeat?: NodeJS.Timeout;
  private upgradeHandler?: (request: IncomingMessage, socket: Duplex, head: Buffer) => void;

  constructor(
    private readonly adapter: HttpAdapterHost,
    private readonly config: ConfigService,
    private readonly auth: SocketAuthService,
    private readonly hub: LiveHub,
    private readonly prisma: PrismaService,
  ) {}

  onApplicationBootstrap(): void {
    this.upgradeHandler = (request, socket, head) => {
      socket.on('error', () => socket.destroy());
      if (request.url?.split('?')[0] !== LIVE_PATH) {
        // The terminal gateway takes its own path. Anything else would hang open forever.
        if (!ExecRequestValidator.serviceId(request.url)) socket.destroy();
        return;
      }
      void this.upgrade(request, socket, head).catch(() => socket.destroy());
    };
    this.adapter.httpAdapter.getHttpServer().on('upgrade', this.upgradeHandler);
    this.heartbeat = setInterval(() => void this.beat(), HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  onApplicationShutdown(): void {
    if (this.upgradeHandler) this.adapter.httpAdapter.getHttpServer().off('upgrade', this.upgradeHandler);
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const socket of this.sockets.values()) socket.terminate();
    this.wss.close();
  }

  /** Closes the sockets of anyone whose sign-in is no longer good. */
  async revalidate(orgId?: string): Promise<void> {
    const clients = this.hub.all().filter((client) => !orgId || client.identity.orgId === orgId);
    await Promise.all(
      clients.map(async (client) => {
        // A database hiccup is not proof of revocation; the next beat retries.
        const identity = await this.auth.current(client.identity).catch(() => client.identity);
        if (identity) {
          client.identity = identity;
          return;
        }
        this.hub.remove(client);
        this.sockets.get(client)?.close(1008, 'signed out');
      }),
    );
  }

  private async upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    if (!SocketOriginValidator.allowed(request.headers, this.config.get<string>('corsOrigin') ?? '')) {
      return this.reject(socket, '403 Forbidden');
    }
    const identity = await this.auth.authenticate(SocketCredentialValidator.cookie(request.headers));
    if (!identity) return this.reject(socket, '401 Unauthorized');
    if (this.full(identity)) return this.reject(socket, '429 Too Many Requests');
    this.wss.handleUpgrade(request, socket, head, (ws) => this.connect(ws, identity));
  }

  private full(identity: SocketIdentity): boolean {
    const clients = this.hub.all();
    if (clients.length >= MAX_SOCKETS) return true;
    return clients.filter((client) => client.identity.userId === identity.userId).length >= MAX_SOCKETS_PER_USER;
  }

  private reject(socket: Duplex, status: string): void {
    socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  }

  private connect(ws: WebSocket, identity: SocketIdentity): void {
    const client: LiveClient = { socket: ws, identity, watched: new Set(), lagging: false };
    let windowStart = Date.now();
    let received = 0;
    this.hub.add(client);
    this.sockets.set(client, ws);
    this.alive.add(ws);
    const drop = () => {
      this.hub.remove(client);
      this.sockets.delete(client);
    };
    ws.on('pong', () => this.alive.add(ws));
    ws.on('close', drop);
    ws.on('error', drop);
    ws.on('message', (raw: RawData) => {
      if (Date.now() - windowStart > MESSAGE_WINDOW_MS) {
        windowStart = Date.now();
        received = 0;
      }
      if (++received > MAX_MESSAGES_PER_WINDOW) return ws.close(1008, 'too many messages');
      void this.onMessage(client, raw.toString()).catch(() => undefined);
    });
  }

  private async onMessage(client: LiveClient, raw: string): Promise<void> {
    const message = ClientMessageValidator.parse(raw);
    if (!message) return;
    if (message.type === 'unwatch') {
      client.watched.delete(message.serviceId);
      return;
    }
    if (client.watched.size >= MAX_WATCHED_SERVICES) return;
    const service = await this.prisma.service.findFirst({
      where: { id: message.serviceId, orgId: client.identity.orgId },
      select: { id: true },
    });
    if (!service) return;
    client.watched.add(service.id);
    client.socket.send(JSON.stringify({ type: 'watching', serviceId: service.id } satisfies LiveServerMessage));
  }

  private async beat(): Promise<void> {
    for (const socket of this.sockets.values()) {
      if (!this.alive.has(socket)) {
        socket.terminate();
        continue;
      }
      this.alive.delete(socket);
      socket.ping();
    }
    await this.revalidate();
  }
}
