import type { UptimeRow } from '../interfaces';

export const UPTIME_DAYS = 90;
const DAY_MS = 86_400_000;

export class UptimeUtil {
  /** Days are UTC, so a day means the same thing whoever is looking. */
  static day(at: Date): Date {
    return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
  }

  static firstDay(now: Date): Date {
    return new Date(this.day(now).getTime() - (UPTIME_DAYS - 1) * DAY_MS);
  }

  // Floored, so any downtime at all shows as less than 100.
  static percent(rows: UptimeRow[]): number | null {
    const up = rows.reduce((sum, row) => sum + row.upMinutes, 0);
    const total = rows.reduce((sum, row) => sum + row.downMinutes, up);
    return total ? Math.floor((up / total) * 10_000) / 100 : null;
  }
}
