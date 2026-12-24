import { Link } from 'react-router-dom';
import { CircleCheck, ExternalLink, Plus, Siren } from 'lucide-react';
import { EmptyState } from '@/components/shared/EmptyState';
import { PageHeader } from '@/components/shared/PageHeader';
import { QueryBoundary } from '@/components/shared/QueryBoundary';
import { Button } from '@/components/ui/button';
import { IncidentCard } from '@/features/incidents/IncidentCard';
import { ReportIncidentDialog } from '@/features/incidents/ReportIncidentDialog';
import { useAuth } from '@/hooks/useAuth';
import { useServices } from '@/hooks/useServicesQueries';
import { useIncidents, useStatusPages } from '@/hooks/useStatusQueries';
import type { Incident } from '@/interfaces/status';

export function IncidentsPage() {
  const incidents = useIncidents();
  const pages = useStatusPages();
  const services = useServices();
  const role = useAuth().user?.role;
  const canPost = role === 'owner' || role === 'admin' || role === 'deployer';
  const canDelete = role === 'owner' || role === 'admin';

  const statusPages = pages.data ?? [];
  const open = (incidents.data ?? []).filter((incident) => incident.status !== 'resolved');
  const resolved = (incidents.data ?? []).filter((incident) => incident.status === 'resolved');

  // The public name first: it is what visitors read next to this incident.
  const namesOf = (incident: Incident) => {
    const page = statusPages.find((candidate) => candidate.id === incident.statusPageId);
    return incident.serviceIds.flatMap(
      (id) => page?.serviceNames[id] ?? services.data?.find((service) => service.id === id)?.name ?? [],
    );
  };

  const report =
    canPost && statusPages.length ? (
      <ReportIncidentDialog
        pages={statusPages}
        trigger={
          <Button>
            <Plus className="size-4" aria-hidden="true" /> Report incident
          </Button>
        }
      />
    ) : null;

  const card = (incident: Incident) => (
    <IncidentCard key={incident.id} incident={incident} serviceNames={namesOf(incident)} canPost={canPost} canDelete={canDelete} />
  );

  const first = statusPages[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Incidents"
        description="Tell your users what is happening. Everything here is shown on your status page."
        actions={
          <>
            {first?.published ? (
              <Button asChild variant="outline">
                <a href={first.domain ? `https://${first.domain}` : `/status/${first.slug}`} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-4" aria-hidden="true" /> View status page
                </a>
              </Button>
            ) : null}
            {report}
          </>
        }
      />

      <QueryBoundary
        isLoading={incidents.isLoading || pages.isLoading}
        isError={incidents.isError || pages.isError}
        error={incidents.error ?? pages.error}
        onRetry={() => {
          void incidents.refetch();
          void pages.refetch();
        }}
      >
        {!statusPages.length ? (
          <EmptyState
            icon={Siren}
            title="Create a status page first"
            description="Incidents are published on a status page, so there has to be one."
            action={
              <Button asChild>
                <Link to="/settings/networking">Set up a status page</Link>
              </Button>
            }
          />
        ) : !incidents.data?.length ? (
          <EmptyState
            icon={CircleCheck}
            title="No incidents"
            description="When something breaks, report it here so your users hear it from you."
            action={report}
          />
        ) : (
          <div className="space-y-10">
            <section className="space-y-4">
              <h2 className="text-xl font-semibold">Open</h2>
              {open.length ? open.map(card) : <p className="text-muted-foreground text-sm">Nothing is open right now.</p>}
            </section>
            {resolved.length ? (
              <section className="space-y-4">
                <h2 className="text-xl font-semibold">Resolved</h2>
                {resolved.map(card)}
              </section>
            ) : null}
          </div>
        )}
      </QueryBoundary>
    </div>
  );
}
