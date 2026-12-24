import { Injectable, Logger } from '@nestjs/common';
import { RequestContext } from '../../common/utils/request-context.util';
import type { WebSocket } from 'ws';
import { PROTOCOL_VERSION, type PanelToAgent } from '@berth/protocol';
import { ReconcilePlanner } from '../reconcile/reconcile-planner.service';
import { ReconcileRepository } from '../reconcile/reconcile.repository';
import { AgentEvents } from '../events/agent-events.service';

@Injectable()
export class AgentRegistry {
  private readonly logger = new Logger(AgentRegistry.name);
  private readonly sockets = new Map<string, WebSocket>();
  private readonly protocols = new Map<string, number>();

  constructor(
    private readonly planner: ReconcilePlanner,
    private readonly repository: ReconcileRepository,
    private readonly events: AgentEvents,
  ) {}

  register(serverId: string, socket: WebSocket, protocol: number): void {
    const existing = this.sockets.get(serverId);
    if (existing && existing !== socket) {
      existing.terminate();
    }
    this.sockets.set(serverId, socket);
    this.protocols.set(serverId, protocol);
  }

  unregister(serverId: string, socket: WebSocket): void {
    if (this.sockets.get(serverId) === socket) {
      this.sockets.delete(serverId);
    }
  }

  /** Cuts a server's live channel, for when its certificate stops being accepted. */
  disconnect(serverId: string): void {
    this.sockets.get(serverId)?.terminate();
    this.sockets.delete(serverId);
  }

  isOnline(serverId: string): boolean {
    return this.sockets.has(serverId);
  }

  /** The protocol the connected agent speaks, or 0 when it is offline. */
  protocolOf(serverId: string): number {
    return this.sockets.has(serverId) ? (this.protocols.get(serverId) ?? PROTOCOL_VERSION) : 0;
  }

  send(serverId: string, message: PanelToAgent): boolean {
    const socket = this.sockets.get(serverId);
    if (!socket || socket.readyState !== socket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  }

  async reconcileServer(
    serverId: string,
    forceServiceIds: string[] = [],
  ): Promise<void> {
    if (!this.isOnline(serverId)) {
      this.logger.debug(`server ${serverId} offline — desired state deferred`);
      return;
    }
    const [services, proxies, panel, statusDomains] = await Promise.all([
      this.planner.desiredForServer(serverId, this.protocols.get(serverId) ?? PROTOCOL_VERSION),
      this.planner.proxyRoutesForServer(serverId),
      this.planner.panelRouteForServer(serverId),
      this.planner.statusDomainsForServer(serverId),
    ]);
    const correlationId = RequestContext.requestId();
    this.logger.log(
      `reconcile -> ${serverId} (${services.length} services)${correlationId ? ` [${correlationId}]` : ''}`,
    );
    this.send(serverId, {
      type: 'Reconcile',
      services,
      proxies,
      panel,
      statusDomains,
      forceServiceIds,
      correlationId,
    });
    this.events.reconciled(serverId);
  }

  async reconcileForService(
    serviceId: string,
    forceRecreate = false,
  ): Promise<void> {
    const serverId = await this.repository.serverIdForService(serviceId);
    if (serverId) {
      await this.reconcileServer(serverId, forceRecreate ? [serviceId] : []);
    }
  }

  removeService(serverId: string, serviceId: string): void {
    this.send(serverId, { type: 'RemoveService', serviceId });
  }

  closeAll(): void {
    for (const socket of this.sockets.values()) {
      socket.terminate();
    }
    this.sockets.clear();
  }
}
