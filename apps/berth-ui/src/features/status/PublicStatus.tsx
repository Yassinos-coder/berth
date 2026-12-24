import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { IncidentTimeline } from '@/features/status/IncidentTimeline';
import { UptimeBars } from '@/features/status/UptimeBars';
import { INCIDENT_IMPACT, OVERALL_HEALTH, SERVICE_HEALTH } from '@/features/status/statusLabels';
import { useBranding, useBrandingIcon } from '@/hooks/useBranding';
import { cn } from '@/lib/utils';
import type { PublicIncident, PublicStatusData } from '@/interfaces/status';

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

  if (query.isPending) {
    return (
      <main className={cn(SHELL, 'bg-background space-y-6 pt-10')} aria-busy="true">
        <span className="sr-only">Loading status</span>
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
        <h1 className="text-2xl font-bold">{missing ? 'There is no status page here' : 'Status is unavailable'}</h1>
        <p className="text-muted-foreground mt-2">
          {missing ? 'Check the address. The page may have been moved or taken offline.' : 'We could not reach the server. This page retries on its own.'}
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
    <div className="bg-background min-h-screen pb-16">
      <header className={cn(SHELL, 'pt-10 pb-6')}>
        <div className="flex items-center gap-3">
          {logo ? <img src={logo} alt="" className="size-9 rounded-md object-contain" /> : null}
          <h1 className="min-w-0 text-3xl font-bold break-words">{page.title}</h1>
        </div>
        {page.description ? <p className="text-muted-foreground mt-2">{page.description}</p> : null}
      </header>

      <main className={cn(SHELL, 'page-enter space-y-10')}>
        <div role="status" className={cn('flex items-center gap-4 rounded-xl p-5', overall.tone)}>
          <overall.icon className="size-8 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="text-xl font-semibold">{overall.label}</h2>
            <p className="text-foreground/70 text-sm">
              Updated {new Date(query.dataUpdatedAt).toLocaleTimeString(undefined, { timeStyle: 'short' })}
            </p>
          </div>
        </div>

        {open.length ? <Incidents title="Happening now" incidents={open} /> : null}

        <section aria-labelledby="services-heading">
          <h2 id="services-heading" className="mb-3 text-xl font-semibold">Services</h2>
          {page.services.length ? (
            <ul className="bg-card divide-y rounded-xl border">
              {page.services.map((service) => (
                <li key={service.id} className="space-y-3 p-4 sm:p-5">
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="min-w-0 truncate font-medium" title={service.name}>{service.name}</h3>
                    <span className={cn('text-sm font-medium', SERVICE_HEALTH[service.health].tone)}>
                      {SERVICE_HEALTH[service.health].label}
                    </span>
                  </div>
                  <UptimeBars service={service} incidents={page.incidents} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">No services are listed yet.</p>
          )}
        </section>

        {past.length ? (
          <Incidents title="Past incidents" incidents={past} />
        ) : (
          <p className="text-muted-foreground text-sm">No resolved incidents in the last 30 days.</p>
        )}
      </main>
    </div>
  );
}

function Incidents({ title, incidents }: { title: string; incidents: PublicIncident[] }) {
  return (
    <section>
      <h2 className="mb-3 text-xl font-semibold">{title}</h2>
      <div className="space-y-4">
        {incidents.map((incident) => (
          <article key={incident.id} className="bg-card space-y-4 rounded-xl border p-4 sm:p-5">
            <div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 className="min-w-0 font-semibold break-words">{incident.title}</h3>
                <span className={cn('rounded-md px-2 py-0.5 text-xs font-medium', INCIDENT_IMPACT[incident.impact].tone)}>
                  {INCIDENT_IMPACT[incident.impact].label}
                </span>
              </div>
              {incident.services.length ? (
                <p className="text-muted-foreground mt-1 text-sm">Affects {incident.services.join(', ')}</p>
              ) : null}
            </div>
            <IncidentTimeline updates={incident.updates} />
          </article>
        ))}
      </div>
    </section>
  );
}
