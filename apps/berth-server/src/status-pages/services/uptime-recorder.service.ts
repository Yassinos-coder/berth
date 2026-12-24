import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { UptimeRepository } from '../repositories/uptime.repository';
import { ServiceHealthUtil } from '../utils/service-health.util';
import { UptimeUtil } from '../utils/uptime.util';

const SAMPLE_MS = 60_000;
const CHECK_RETENTION_MS = 86_400_000;

/** Counts each published service as up or down once a minute. */
@Injectable()
export class UptimeRecorderService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(UptimeRecorderService.name);
  private timer?: NodeJS.Timeout;
  private prunedDay?: number;

  constructor(private readonly uptime: UptimeRepository) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.sample(), SAMPLE_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async sample(now = new Date()): Promise<void> {
    try {
      // A first build has nothing serving yet, so it is neither up nor down.
      const services = (await this.uptime.watched()).filter(
        (service) => service.lastDeployedAt || (service.state !== 'building' && service.state !== 'starting'),
      );
      const day = UptimeUtil.day(now);
      if (services.length) {
        await this.uptime.record(
          now,
          day,
          services.map((service) => ({
            serviceId: service.id,
            health: ServiceHealthUtil.of(service.state, service.server.status),
          })),
        );
      }
      if (this.prunedDay === day.getTime()) return;
      await this.uptime.prune(UptimeUtil.firstDay(now), new Date(now.getTime() - CHECK_RETENTION_MS));
      this.prunedDay = day.getTime();
    } catch (error) {
      this.logger.warn(`uptime sample failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
