import type { UptimeHistory, UptimeRow } from '../interfaces';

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

  static history(rows: UptimeRow[], now: Date): UptimeHistory {
    const byDay = new Map(rows.map((row) => [this.key(row.day), row]));
    const first = this.firstDay(now).getTime();
    let up = 0;
    let down = 0;
    const days = Array.from({ length: UPTIME_DAYS }, (_, index) => {
      const day = this.key(new Date(first + index * DAY_MS));
      const row = byDay.get(day);
      up += row?.upMinutes ?? 0;
      down += row?.downMinutes ?? 0;
      return { day, percent: row ? this.percent(row.upMinutes, row.downMinutes) : null };
    });
    return { percent: this.percent(up, down), days };
  }

  // Floored, so any downtime at all shows as less than 100.
  private static percent(up: number, down: number): number | null {
    const total = up + down;
    return total ? Math.floor((up / total) * 10_000) / 100 : null;
  }

  private static key(day: Date): string {
    return day.toISOString().slice(0, 10);
  }
}
