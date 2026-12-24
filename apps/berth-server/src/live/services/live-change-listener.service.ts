import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Client } from 'pg';
import { LIVE_CHANNEL } from '../constants/live.constants';
import type { LiveEntity } from '../interfaces';
import { LiveChangeValidator } from '../validators/live-change.validator';
import { LiveHub } from './live-hub.service';
import { LiveGatewayService } from '../gateway/live-gateway.service';

const RETRY_MS = 5000;

/** Turns the database's change notifications into browser events. */
@Injectable()
export class LiveChangeListener implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LiveChangeListener.name);
  private client?: Client;
  private retry?: NodeJS.Timeout;
  private stopped = false;

  constructor(
    private readonly hub: LiveHub,
    private readonly gateway: LiveGatewayService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    void this.listen();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    await this.client?.end().catch(() => undefined);
  }

  handle(payload: string): void {
    const change = LiveChangeValidator.parse(payload);
    if (!change) return;
    // A removed session or a changed member must not wait for the next heartbeat.
    if (change.table === 'Session' || change.table === 'User') void this.gateway.revalidate(change.orgId);
    const entity: LiveEntity | undefined = LiveChangeValidator.entity(change.table);
    if (entity) this.hub.changed(change.orgId, entity);
  }

  private async listen(): Promise<void> {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    this.client = client;
    let lost = false;
    const reconnect = (error?: Error) => {
      if (lost || this.stopped) return;
      lost = true;
      this.logger.warn(`change feed lost, retrying: ${error?.message ?? 'connection ended'}`);
      void client.end().catch(() => undefined);
      this.retry = setTimeout(() => void this.listen(), RETRY_MS);
    };
    client.on('error', reconnect);
    client.on('end', () => reconnect());
    client.on('notification', (message) => this.handle(message.payload ?? ''));
    try {
      await client.connect();
      await client.query(`LISTEN ${LIVE_CHANNEL}`);
      // Anything written while the feed was down was not announced.
      this.hub.resync();
    } catch (error) {
      reconnect(error as Error);
    }
  }
}
