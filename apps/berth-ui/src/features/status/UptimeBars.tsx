import { cn } from '@/lib/utils';
import type { PublicService } from '@/interfaces/status';

const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', timeZone: 'UTC' });

function tone(percent: number | null): string {
  if (percent === null) return 'bg-muted';
  if (percent === 100) return 'bg-success';
  return percent >= 99 ? 'bg-warning' : 'bg-destructive';
}

/** One bar per day, oldest on the left. */
export function UptimeBars({ name, uptime }: { name: string; uptime: PublicService['uptime'] }) {
  const summary =
    uptime.percent === null ? 'No history yet' : `${uptime.percent}% uptime`;

  return (
    <div>
      <div role="img" aria-label={`${name}, last ${uptime.days.length} days: ${summary}`} className="flex h-8 gap-px">
        {uptime.days.map(({ day, percent }) => (
          <span
            key={day}
            title={`${DATE.format(new Date(day))}: ${percent === null ? 'no data' : `${percent}%`}`}
            className={cn('min-w-0 flex-1 rounded-[2px]', tone(percent))}
          />
        ))}
      </div>
      <div className="text-muted-foreground mt-1.5 flex justify-between gap-3 text-xs tabular-nums">
        <span>{uptime.days.length} days ago</span>
        <span>{summary}</span>
        <span>Today</span>
      </div>
    </div>
  );
}
