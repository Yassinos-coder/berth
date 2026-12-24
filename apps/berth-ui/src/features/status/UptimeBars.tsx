import { useContext, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { StatusLocaleContext } from '@/features/status/statusLocaleContext';
import { StatusLocaleUtil } from '@/features/status/statusLocale';
import { UptimeCheckUtil, type CheckLevel } from '@/features/status/uptimeCheck';
import { cn } from '@/lib/utils';
import type { PublicIncident, PublicService, StatusLocale, UptimeCheck } from '@/interfaces/status';

const TIME: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
const SLOTS = 60;

const LEVEL: Record<CheckLevel, { bar: string; border: string }> = {
  none: { bar: 'bg-muted', border: 'border-border' },
  good: { bar: 'bg-success', border: 'border-success' },
  warning: { bar: 'bg-caution', border: 'border-caution' },
  bad: { bar: 'bg-destructive', border: 'border-destructive' },
};

interface UptimeBarsProps {
  service: PublicService;
  incidents: PublicIncident[];
}

/** One rectangle per check, newest on the right. Pointing at one, or arrowing to it, tells what it saw. */
export function UptimeBars({ service, incidents }: UptimeBarsProps) {
  const [active, setActive] = useState<number | null>(null);
  const { code, strings } = useContext(StatusLocaleContext);
  const summary =
    service.uptimePercent === null
      ? strings.noHistory
      : strings.uptime(new Intl.NumberFormat(code, { style: 'percent', maximumFractionDigits: 2 }).format(service.uptimePercent / 100));
  const checks = service.checks.slice(-SLOTS);
  // Empty slots on the left until there are enough checks to fill the row.
  const slots = Array.from({ length: SLOTS }, (_, index) => {
    const check = checks[index - (SLOTS - checks.length)];
    const found = check ? UptimeCheckUtil.incidentsAt(check.at, service.id, incidents) : [];
    return { check, incidents: found, level: UptimeCheckUtil.level(check?.health, found) };
  });
  const shown = active === null ? null : slots[active];

  // By position, not by bar: a bar is only a few pixels wide on a phone.
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.floor(((event.clientX - box.left) / box.width) * SLOTS);
    setActive(Math.min(SLOTS - 1, Math.max(0, index)));
  };

  const step = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return setActive(null);
    const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!by) return;
    event.preventDefault();
    setActive((current) => Math.min(SLOTS - 1, Math.max(0, (current ?? SLOTS - 1) + by)));
  };

  // The bubble leans with its position, so it never leaves the card at either end.
  const at = active === null ? 0 : ((active + 0.5) / SLOTS) * 100;

  const textDirection = StatusLocaleUtil.direction((code ?? 'en') as StatusLocale);

  return (
    // Time runs left to right in every language; only the words inside turn.
    <div dir="ltr">
      <div className="relative">
        {shown ? (
          <div
            role="tooltip"
            dir={textDirection}
            className={cn(
              'bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 pointer-events-none absolute bottom-full z-10 mb-3 w-64 max-w-full rounded-lg border-2 p-3 shadow-lg duration-150',
              LEVEL[shown.level].border,
            )}
            style={{ left: `${at}%`, transform: `translateX(-${at}%)` }}
          >
            <CheckDetail check={shown.check} level={shown.level} incidents={shown.incidents} />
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
          aria-label={strings.barsLabel(service.name, checks.length, summary)}
          className="focus-visible:ring-ring/50 flex h-8 touch-pan-y gap-px rounded-sm outline-none focus-visible:ring-[3px]"
          onPointerMove={point}
          onPointerDown={point}
          onPointerLeave={(event) => event.pointerType === 'mouse' && setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={step}
        >
          {slots.map(({ check, level }, index) => (
            <span
              // Keyed by time, so a rectangle keeps its identity as newer checks push it left.
              key={check?.at ?? `empty-${index}`}
              data-level={level}
              className={cn(
                'min-w-0 flex-1 rounded-[2px] transition-transform duration-150 ease-out motion-reduce:transition-none',
                LEVEL[level].bar,
                check && 'animate-in fade-in-0 slide-in-from-right-1 duration-300 motion-reduce:animate-none',
                index === active && 'z-10 scale-x-[1.6] scale-y-[1.35]',
              )}
            />
          ))}
        </div>
      </div>
      <div className="text-muted-foreground mt-1.5 flex justify-between gap-3 text-xs tabular-nums">
        <span dir="auto">{checks.length ? new Date(checks[0].at).toLocaleString(code, TIME) : strings.noChecks}</span>
        <span dir={textDirection}>{summary}</span>
        <span dir="auto">{strings.now}</span>
      </div>
    </div>
  );
}

interface CheckDetailProps {
  check?: UptimeCheck;
  level: CheckLevel;
  incidents: PublicIncident[];
}

function CheckDetail({ check, level, incidents }: CheckDetailProps) {
  const { code, strings } = useContext(StatusLocaleContext);
  if (!check) return <p className="text-muted-foreground text-sm">{strings.notChecked}</p>;

  return (
    <div className="space-y-1.5 text-start">
      <p className="text-muted-foreground text-xs tabular-nums">{new Date(check.at).toLocaleString(code, TIME)}</p>
      {incidents.length ? (
        <ul className="space-y-1">
          {incidents.map((incident) => (
            <li key={incident.id} className="flex items-start gap-2 text-sm font-medium">
              <Dot level={UptimeCheckUtil.impactLevel(incident.impact)} />
              <span dir="auto" className="min-w-0 break-words">{incident.title}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex items-start gap-2 text-sm font-medium">
          <Dot level={level} />
          {strings.quiet[check.health]}
        </p>
      )}
    </div>
  );
}

function Dot({ level }: { level: CheckLevel }) {
  return <span aria-hidden="true" className={cn('mt-1.5 size-2 shrink-0 rounded-full', LEVEL[level].bar)} />;
}
