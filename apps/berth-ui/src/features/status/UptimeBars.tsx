import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { UptimeDayUtil, type DayLevel } from '@/features/status/uptimeDay';
import { cn } from '@/lib/utils';
import type { PublicIncident, PublicService } from '@/interfaces/status';

const DATE = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });

const LEVEL: Record<DayLevel, { bar: string; border: string }> = {
  none: { bar: 'bg-muted', border: 'border-border' },
  good: { bar: 'bg-success', border: 'border-success' },
  warning: { bar: 'bg-caution', border: 'border-caution' },
  bad: { bar: 'bg-destructive', border: 'border-destructive' },
};

interface UptimeBarsProps {
  service: PublicService;
  incidents: PublicIncident[];
}

/** One bar per day, oldest on the left. Pointing at a day, or arrowing to it, tells what happened. */
export function UptimeBars({ service, incidents }: UptimeBarsProps) {
  const { days, percent } = service.uptime;
  const [active, setActive] = useState<number | null>(null);
  const summary = percent === null ? 'No history yet' : `${percent}% uptime`;
  const perDay = days.map(({ day, percent }) => {
    const found = UptimeDayUtil.incidentsOn(day, service.id, incidents);
    return { day, percent, incidents: found, level: UptimeDayUtil.level(percent, found) };
  });
  const shown = active === null ? null : perDay[active];

  // By position, not by bar: a bar is only a few pixels wide on a phone.
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.floor(((event.clientX - box.left) / box.width) * days.length);
    setActive(Math.min(days.length - 1, Math.max(0, index)));
  };

  const step = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return setActive(null);
    const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!by) return;
    event.preventDefault();
    setActive((current) => Math.min(days.length - 1, Math.max(0, (current ?? days.length - 1) + by)));
  };

  // The bubble leans with its position, so it never leaves the card at either end.
  const at = active === null ? 0 : ((active + 0.5) / days.length) * 100;

  return (
    <div>
      <div className="relative">
        {shown ? (
          <div
            role="tooltip"
            className={cn(
              'bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 pointer-events-none absolute bottom-full z-10 mb-3 w-64 max-w-full rounded-lg border-2 p-3 shadow-lg duration-150',
              LEVEL[shown.level].border,
            )}
            style={{ left: `${at}%`, transform: `translateX(-${at}%)` }}
          >
            <DayDetail day={shown.day} percent={shown.percent} level={shown.level} incidents={shown.incidents} />
          </div>
        ) : null}
        {shown ? (
          <span
            aria-hidden="true"
            className={cn('bg-popover absolute bottom-full z-20 mb-2 size-2.5 -translate-x-1/2 rotate-45 border-r-2 border-b-2', LEVEL[shown.level].border)}
            style={{ left: `${at}%` }}
          />
        ) : null}
        <div
          role="group"
          tabIndex={0}
          aria-label={`${service.name}, last ${days.length} days: ${summary}. Use the arrow keys to read a day.`}
          className="focus-visible:ring-ring/50 flex h-8 touch-pan-y gap-px rounded-sm outline-none focus-visible:ring-[3px]"
          onPointerMove={point}
          onPointerDown={point}
          onPointerLeave={(event) => event.pointerType === 'mouse' && setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={step}
        >
          {perDay.map(({ day, level }, index) => (
            <span
              key={day}
              data-level={level}
              className={cn(
                'min-w-0 flex-1 rounded-[2px] transition-transform duration-150 ease-out motion-reduce:transition-none',
                LEVEL[level].bar,
                index === active && 'z-10 scale-x-[1.8] scale-y-[1.35]',
              )}
            />
          ))}
        </div>
      </div>
      <div className="text-muted-foreground mt-1.5 flex justify-between gap-3 text-xs tabular-nums">
        <span>{days.length} days ago</span>
        <span>{summary}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

interface DayDetailProps {
  day: string;
  percent: number | null;
  level: DayLevel;
  incidents: PublicIncident[];
}

function DayDetail({ day, percent, level, incidents }: DayDetailProps) {
  const quiet = level === 'none' ? 'No data for this day' : level === 'good' ? 'All good, no incidents' : 'Some downtime, nothing reported';

  return (
    <div className="space-y-1.5 text-left">
      <p className="text-muted-foreground text-xs">{DATE.format(new Date(day))}</p>
      {incidents.length ? (
        <ul className="space-y-1">
          {incidents.map((incident) => (
            <li key={incident.id} className="flex items-start gap-2 text-sm font-medium">
              <Dot level={UptimeDayUtil.impactLevel(incident.impact)} />
              <span className="min-w-0 break-words">{incident.title}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex items-start gap-2 text-sm font-medium">
          <Dot level={level} />
          {quiet}
        </p>
      )}
      {percent === null ? null : <p className="text-muted-foreground text-xs tabular-nums">{percent}% uptime</p>}
    </div>
  );
}

function Dot({ level }: { level: DayLevel }) {
  return <span aria-hidden="true" className={cn('mt-1.5 size-2 shrink-0 rounded-full', LEVEL[level].bar)} />;
}
