import { WaterLines } from '@/components/effects/WaterLines';
import { cn } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
interface Page { title: string; description: string; overall: string; services: Array<{ id: string; name: string; state: string }>; incidents: Array<{ id: string; title: string; message: string; resolved: boolean; createdAt: string }> }
export function PublicStatusPage() {
  const { slug = '' } = useParams(); const query = useQuery({ queryKey: ['public-status', slug], queryFn: async () => { const response = await fetch(`/api/status/${encodeURIComponent(slug)}`); if (!response.ok) throw new Error('Status page not found'); return response.json() as Promise<Page>; }, refetchInterval: 30_000 });
  if (query.isLoading) return <main className="mx-auto max-w-3xl p-8">Loading status…</main>;
  if (!query.data) return <main className="mx-auto max-w-3xl p-8">Status page unavailable.</main>;
  const page = query.data;
  const healthy = page.overall === 'operational';

  return (
    <div className="bg-background min-h-screen">
      <header className="relative border-b">
        <WaterLines className="[mask-image:linear-gradient(90deg,transparent_30%,#000_75%)]" />
        <div className="relative mx-auto max-w-3xl px-6 pt-16 pb-8">
          <h1 className="text-4xl font-bold">{page.title}</h1>
          <p className="text-muted-foreground mt-2">{page.description}</p>
        </div>
      </header>
      <main className="page-enter mx-auto max-w-3xl space-y-8 p-6">
        <p
          className={cn(
            'rounded-xl p-4 font-medium',
            healthy ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning',
          )}
        >
          {healthy ? 'All systems operational' : 'Some systems are degraded'}
        </p>
        <section className="bg-card stagger divide-y rounded-xl border">
          {page.services.map((service) => (
            <div key={service.id} className="flex justify-between gap-4 p-4">
              <span className="min-w-0 truncate">{service.name}</span>
              <span className={service.state === 'running' ? 'text-success' : 'text-warning'}>
                {service.state}
              </span>
            </div>
          ))}
        </section>
        <section>
          <h2 className="mb-3 text-xl font-semibold">Incidents</h2>
          {page.incidents.length ? (
            page.incidents.map((incident) => (
              <article key={incident.id} className="bg-card mb-3 rounded-xl border p-4">
                <div className="flex justify-between gap-4">
                  <strong>{incident.title}</strong>
                  <span>{incident.resolved ? 'Resolved' : 'Investigating'}</span>
                </div>
                <p className="text-muted-foreground mt-2">{incident.message}</p>
              </article>
            ))
          ) : (
            <p className="text-muted-foreground">No incidents reported.</p>
          )}
        </section>
      </main>
    </div>
  );
}
