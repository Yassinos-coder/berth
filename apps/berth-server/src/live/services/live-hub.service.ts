import { Injectable } from '@nestjs/common';
import type { LogLine, MetricPoint } from '../../services/interfaces';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CHANGE_FLUSH_MS,
  HARD_BUFFER_BYTES,
  LOG_FLUSH_MS,
  MAX_LOG_BATCH,
  SOFT_BUFFER_BYTES,
  USAGE_INTERVAL_MS,
} from '../constants/live.constants';
import type { LiveClient, LiveEntity, LiveServerMessage } from '../interfaces';

/** Fans events out to the browsers allowed to see them. Holds only the open sockets of this process. */
@Injectable()
export class LiveHub {
  private readonly clients = new Set<LiveClient>();
  private readonly changes = new Map<string, Set<LiveEntity>>();
  private readonly logs = new Map<string, LogLine[]>();
  private readonly serviceOrgs = new Map<string, string>();
  private readonly usageSentAt = new Map<string, number>();
  private changeTimer?: NodeJS.Timeout;
  private logTimer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  add(client: LiveClient): void {
    this.clients.add(client);
  }

  remove(client: LiveClient): void {
    this.clients.delete(client);
  }

  all(): LiveClient[] {
    return [...this.clients];
  }

  /** Organisation-wide: says what changed, never what it changed to. */
  changed(orgId: string, entity: LiveEntity): void {
    if (!this.all().some((client) => client.identity.orgId === orgId)) return;
    const entities = this.changes.get(orgId) ?? new Set<LiveEntity>();
    entities.add(entity);
    this.changes.set(orgId, entities);
    this.changeTimer ??= setTimeout(() => this.flushChanges(), CHANGE_FLUSH_MS);
  }

  log(serviceId: string, line: LogLine): void {
    if (this.watchers(serviceId).length === 0) return;
    const lines = this.logs.get(serviceId) ?? [];
    lines.push(line);
    if (lines.length > MAX_LOG_BATCH) lines.splice(0, lines.length - MAX_LOG_BATCH);
    this.logs.set(serviceId, lines);
    this.logTimer ??= setTimeout(() => this.flushLogs(), LOG_FLUSH_MS);
  }

  logsReset(serviceId: string): void {
    this.logs.delete(serviceId);
    this.toWatchers(serviceId, { type: 'logs-reset', serviceId });
  }

  metric(serviceId: string, point: MetricPoint): void {
    this.toWatchers(serviceId, { type: 'metric', serviceId, point });
    if (this.clients.size > 0) void this.usageChanged(serviceId);
  }

  resync(): void {
    for (const client of this.clients) this.send(client, { type: 'resync' });
  }

  private async usageChanged(serviceId: string): Promise<void> {
    let orgId = this.serviceOrgs.get(serviceId);
    if (!orgId) {
      const service = await this.prisma.service
        .findUnique({ where: { id: serviceId }, select: { orgId: true } })
        .catch(() => null);
      if (!service) return;
      orgId = service.orgId;
      this.serviceOrgs.set(serviceId, orgId);
    }
    if (Date.now() - (this.usageSentAt.get(orgId) ?? 0) < USAGE_INTERVAL_MS) return;
    this.usageSentAt.set(orgId, Date.now());
    this.changed(orgId, 'usage');
  }

  private watchers(serviceId: string): LiveClient[] {
    return this.all().filter((client) => client.watched.has(serviceId));
  }

  private toWatchers(serviceId: string, message: LiveServerMessage): void {
    for (const client of this.watchers(serviceId)) this.send(client, message);
  }

  private flushChanges(): void {
    this.changeTimer = undefined;
    for (const client of this.clients) {
      const entities = this.changes.get(client.identity.orgId);
      if (entities) this.send(client, { type: 'changed', entities: [...entities] });
    }
    this.changes.clear();
  }

  private flushLogs(): void {
    this.logTimer = undefined;
    for (const [serviceId, lines] of this.logs) this.toWatchers(serviceId, { type: 'logs', serviceId, lines });
    this.logs.clear();
  }

  private send(client: LiveClient, message: LiveServerMessage): void {
    const buffered = client.socket.bufferedAmount;
    if (buffered > HARD_BUFFER_BYTES) {
      client.socket.terminate();
      this.clients.delete(client);
      return;
    }
    if (buffered > SOFT_BUFFER_BYTES) {
      client.lagging = true;
      return;
    }
    if (client.lagging) {
      client.lagging = false;
      client.socket.send(JSON.stringify({ type: 'resync' } satisfies LiveServerMessage));
    }
    client.socket.send(JSON.stringify(message));
  }
}
