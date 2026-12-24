import { Injectable, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import { PrismaService } from '../../prisma/prisma.service';
import { SocketAuthService } from '../../live/services/socket-auth.service';
import { SocketCredentialValidator } from '../../live/validators/socket-credential.validator';
import { SocketOriginValidator } from '../../live/validators/socket-origin.validator';
import type { SocketIdentity } from '../../live/interfaces';
import { ExecSessionService } from '../exec/exec-session.service';
import { ExecRequestValidator } from '../validators/exec-request.validator';

const REVALIDATE_MS = 30_000;

@Injectable()
export class BrowserExecGateway implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  private upgradeHandler?: (request: IncomingMessage, socket: Duplex, head: Buffer) => void;

  constructor(
    private readonly adapter: HttpAdapterHost,
    private readonly config: ConfigService,
    private readonly auth: SocketAuthService,
    private readonly prisma: PrismaService,
    private readonly exec: ExecSessionService,
  ) {}

  onApplicationBootstrap(): void {
    const server = this.adapter.httpAdapter.getHttpServer();
    this.upgradeHandler = (request, socket, head) => {
      const serviceId = ExecRequestValidator.serviceId(request.url);
      if (!serviceId) return;
      socket.on('error', () => socket.destroy());
      this.wss.handleUpgrade(request, socket, head, (ws) => {
        void this.connect(ws, request, serviceId).catch(() => ws.close(1011, 'terminal failed'));
      });
    };
    server.on('upgrade', this.upgradeHandler);
  }

  onApplicationShutdown(): void {
    const server = this.adapter.httpAdapter.getHttpServer();
    if (this.upgradeHandler) server.off('upgrade', this.upgradeHandler);
    this.wss.close();
  }

  private async connect(ws: WebSocket, request: IncomingMessage, serviceId: string): Promise<void> {
    const identity = await this.authenticate(request);
    if (!identity) return ws.close(1008, 'unauthorized');
    // A shell changes things, so it needs more than the read access a viewer has.
    if (identity.role === Role.viewer) return ws.close(1008, 'your role cannot open a terminal');
    const service = await this.prisma.service.findFirst({ where: { id: serviceId, orgId: identity.orgId }, select: { serverId: true } });
    if (!service) return ws.close(1008, 'service not found');

    const sessionId = randomUUID();
    if (!this.exec.start(sessionId, ws, service.serverId, `berth-${serviceId}`)) return ws.close(1013, 'agent offline');
    const revalidate = setInterval(() => void this.revalidate(ws, identity), REVALIDATE_MS);
    const stop = () => {
      clearInterval(revalidate);
      this.exec.stop(sessionId);
    };
    ws.on('message', (raw: RawData) => this.onMessage(sessionId, raw));
    ws.once('close', stop);
    ws.once('error', stop);
  }

  private async revalidate(ws: WebSocket, identity: SocketIdentity): Promise<void> {
    const current = await this.auth.current(identity).catch(() => identity);
    if (!current || current.role === Role.viewer) ws.close(1008, 'signed out');
  }

  private onMessage(sessionId: string, raw: RawData): void {
    try {
      const message = JSON.parse(raw.toString()) as { type?: string; data?: string; cols?: number; rows?: number };
      if (message.type === 'input' && typeof message.data === 'string' && message.data.length <= 65536) {
        this.exec.input(sessionId, message.data);
      } else if (
        message.type === 'resize'
        && Number.isInteger(message.cols)
        && Number.isInteger(message.rows)
        && message.cols! > 0 && message.cols! <= 1000
        && message.rows! > 0 && message.rows! <= 1000
      ) {
        this.exec.resize(sessionId, message.cols!, message.rows!);
      }
    } catch { /* Invalid browser frames are ignored. */ }
  }

  /** A browser sends the cookie and must come from the panel; the CLI sends its token itself. */
  private async authenticate(request: IncomingMessage): Promise<SocketIdentity | null> {
    const cookie = SocketCredentialValidator.cookie(request.headers);
    if (!cookie) return this.auth.authenticateCli(SocketCredentialValidator.protocol(request.headers));
    if (!SocketOriginValidator.allowed(request.headers, this.config.get<string>('corsOrigin') ?? '')) return null;
    return this.auth.authenticate(cookie);
  }
}
