import { useContext, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { IncidentTimeline } from '@/features/status/IncidentTimeline';
import { UptimeBars } from '@/features/status/UptimeBars';
import { STATUS_LOCALES } from '@/features/status/locales';
import { StatusLocaleUtil } from '@/features/status/statusLocale';
import { StatusLocaleContext } from '@/features/status/statusLocaleContext';
import { INCIDENT_IMPACT, OVERALL_HEALTH, SERVICE_HEALTH } from '@/features/status/statusLabels';
import { useBranding, useBrandingIcon } from '@/hooks/useBranding';
import { cn } from '@/lib/utils';
import type { PublicIncident, PublicStatusData, StatusLocale } from '@/interfaces/status';

const REFRESH_MS = 15_000;
const LISTED_MS = 30 * 86_400_000;
const SHELL = 'mx-auto w-full max-w-3xl px-4 sm:px-6';

interface PublicStatusProps {
  queryKey: string[];
  load: () => Promise<PublicStatusData>;
}

/** What visitors see, on `/status/:slug` and on a custom status domain. */
export function PublicStatus({ queryKey, load }: PublicStatusProps) {
  const query = useQuery({ queryKey, queryFn: load, refetchInterval: REFRESH_MS, retry: 1 });
  const logo = useBranding().data?.logo;
  useBrandingIcon();
  const title = query.data?.title;

  useEffect(() => {
    if (title) document.title = title;
  }, [title]);

  const [chosen, setChosen] = useState(StatusLocaleUtil.stored);
  // Before the page is known (loading, not found) every language is on offer.
  const offered = query.data?.locales?.length ? query.data.locales : StatusLocaleUtil.all();
  const code = StatusLocaleUtil.pick(offered, chosen, navigator.languages);
  const { strings } = STATUS_LOCALES[code];
  const direction = StatusLocaleUtil.direction(code);

  // Restored on leaving: inside the panel this route shares the document with the rest of the app.
  useEffect(() => {
    const root = document.documentElement;
    const before = { lang: root.lang, dir: root.dir };
    root.lang = code;
    root.dir = direction;
    return () => {
      root.lang = before.lang;
      root.dir = before.dir;
    };
  }, [code, direction]);

  const choose = (next: StatusLocale) => {
    StatusLocaleUtil.remember(next);
    setChosen(next);
  };

  if (query.isPending) {
    return (
      <main className={cn(SHELL, 'bg-background space-y-6 pt-10')} aria-busy="true">
        <span className="sr-only">{strings.loading}</span>
        <div className="bg-muted h-9 w-56 animate-pulse rounded-md" />
        <div className="bg-muted h-20 animate-pulse rounded-xl" />
        <div className="bg-muted h-56 animate-pulse rounded-xl" />
      </main>
    );
  }

  if (!query.data) {
    const missing = query.error?.message === 'not-found';
    return (
      <main className={cn(SHELL, 'pt-24')}>
        <h1 className="text-2xl font-bold">{missing ? strings.missingTitle : strings.unavailableTitle}</h1>
        <p className="text-muted-foreground mt-2">
          {missing ? strings.missingBody : strings.unavailableBody}
        </p>
      </main>
    );
  }

  const page = query.data;
  const overall = OVERALL_HEALTH[page.overall];
  const open = page.incidents.filter((incident) => incident.status !== 'resolved');
  // The bars look back 90 days; the list below only 30.
  const past = page.incidents.filter(
    (incident) => incident.resolvedAt && query.dataUpdatedAt - Date.parse(incident.resolvedAt) < LISTED_MS,
  );

  return (
    <StatusLocaleContext.Provider value={{ code, strings }}>
    <div className="bg-background min-h-screen pb-16">
      <header className={cn(SHELL, 'pt-10 pb-6')}>
        <div className="flex items-center gap-3">
          {logo ? <img src={logo} alt="" className="size-9 rounded-md object-contain" /> : null}
          <h1 dir="auto" className="min-w-0 flex-1 text-3xl font-bold break-words">{page.title}</h1>
          {offered.length > 1 ? (
            <select
              aria-label={strings.language}
              value={code}
              onChange={(event) => choose(event.target.value as StatusLocale)}
              className="bg-card focus-visible:ring-ring/50 h-10 shrink-0 rounded-md border px-2 text-sm outline-none focus-visible:ring-[3px]"
            >
              {offered.map((option) => (
                <option key={option} value={option}>{STATUS_LOCALES[option].name}</option>
              ))}
            </select>
          ) : null}
        </div>
        {page.description ? <p dir="auto" className="text-muted-foreground mt-2">{page.description}</p> : null}
      </header>

      <main className={cn(SHELL, 'page-enter space-y-10')}>
        <div role="status" className={cn('flex items-center gap-4 rounded-xl p-5', overall.tone)}>
          <overall.icon className="size-8 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="text-xl font-semibold">{strings.overall[page.overall]}</h2>
            <p className="text-foreground/70 text-sm">
              {strings.updated(new Date(query.dataUpdatedAt).toLocaleTimeString(code, { timeStyle: 'short' }))}
            </p>
          </div>
        </div>

        {open.length ? <Incidents title={strings.happeningNow} incidents={open} /> : null}

        <section aria-labelledby="services-heading">
          <h2 id="services-heading" className="mb-3 text-xl font-semibold">{strings.services}</h2>
          {page.services.length ? (
            <ul className="bg-card divide-y rounded-xl border">
              {page.services.map((service) => (
                <li key={service.id} className="space-y-3 p-4 sm:p-5">
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 dir="auto" className="min-w-0 truncate font-medium" title={service.name}>{service.name}</h3>
                    <span className={cn('text-sm font-medium', SERVICE_HEALTH[service.health].tone)}>
                      {strings.health[service.health]}
                    </span>
                  </div>
                  <UptimeBars service={service} incidents={page.incidents} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{strings.noServices}</p>
          )}
        </section>

        {past.length ? (
          <Incidents title={strings.pastIncidents} incidents={past} />
        ) : (
          <p className="text-muted-foreground text-sm">{strings.noRecent}</p>
        )}
      </main>
    </div>
    </StatusLocaleContext.Provider>
  );
}

function Incidents({ title, incidents }: { title: string; incidents: PublicIncident[] }) {
  const { code, strings } = useContext(StatusLocaleContext);
  const list = new Intl.ListFormat(code, { style: 'short', type: 'conjunction' });

  return (
    <section>
      <h2 className="mb-3 text-xl font-semibold">{title}</h2>
      <div className="space-y-4">
        {incidents.map((incident) => (
          <article key={incident.id} className="bg-card space-y-4 rounded-xl border p-4 sm:p-5">
            <div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 dir="auto" className="min-w-0 font-semibold break-words">{incident.title}</h3>
                <span className={cn('rounded-md px-2 py-0.5 text-xs font-medium', INCIDENT_IMPACT[incident.impact].tone)}>
                  {strings.impact[incident.impact]}
                </span>
              </div>
              {incident.services.length ? (
                <p className="text-muted-foreground mt-1 text-sm">{strings.affects(list.format(incident.services))}</p>
              ) : null}
            </div>
            <IncidentTimeline updates={incident.updates} />
          </article>
        ))}
      </div>
    </section>
  );
}
