import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { NativeSelect } from '@/features/incidents/NativeSelect';
import { INCIDENT_IMPACT, INCIDENT_STATUS } from '@/features/status/statusLabels';
import { useServices } from '@/hooks/useServicesQueries';
import { useReportIncident } from '@/hooks/useStatusQueries';
import type { IncidentImpact, IncidentInput, IncidentStatus, StatusPage } from '@/interfaces/status';

export function ReportIncidentDialog({ pages, trigger }: { pages: StatusPage[]; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Report an incident</DialogTitle>
          <DialogDescription>It appears on the status page as soon as you publish it.</DialogDescription>
        </DialogHeader>
        <ReportForm pages={pages} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ReportForm({ pages, onDone }: { pages: StatusPage[]; onDone: () => void }) {
  const services = useServices();
  const report = useReportIncident();
  const [form, setForm] = useState<IncidentInput>({
    statusPageId: pages[0]?.id ?? '',
    title: '',
    message: '',
    status: 'investigating',
    impact: 'minor',
    serviceIds: [],
  });
  const set = (patch: Partial<IncidentInput>) => setForm((current) => ({ ...current, ...patch }));
  const page = pages.find((candidate) => candidate.id === form.statusPageId);
  const listed = (page?.serviceIds ?? []).map((id) => ({
    id,
    name: page?.serviceNames[id] ?? services.data?.find((service) => service.id === id)?.name ?? id,
  }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    report.mutate(form, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {pages.length > 1 ? (
        <NativeSelect
          label="Status page"
          value={form.statusPageId}
          options={pages.map((candidate) => [candidate.id, candidate.title])}
          onChange={(statusPageId) => set({ statusPageId, serviceIds: [] })}
        />
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="incident-title">What is wrong</Label>
        <Input
          id="incident-title"
          required
          maxLength={120}
          placeholder="Sign-in is failing for some users"
          value={form.title}
          onChange={(event) => set({ title: event.target.value })}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <NativeSelect
          label="Impact"
          value={form.impact}
          options={Object.entries(INCIDENT_IMPACT).map(([value, { label }]) => [value, label])}
          onChange={(impact) => set({ impact: impact as IncidentImpact })}
        />
        <NativeSelect
          label="Status"
          value={form.status}
          options={Object.entries(INCIDENT_STATUS)}
          onChange={(status) => set({ status: status as IncidentStatus })}
        />
      </div>

      {listed.length ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Affected services</legend>
          <div className="flex flex-wrap gap-2">
            {listed.map((service) => (
              <label key={service.id} className="has-checked:border-primary has-checked:bg-primary/10 flex min-h-9 items-center gap-2 rounded-md border px-3 text-sm">
                <input
                  type="checkbox"
                  className="accent-primary size-4"
                  checked={form.serviceIds.includes(service.id)}
                  onChange={(event) =>
                    set({
                      serviceIds: event.target.checked
                        ? [...form.serviceIds, service.id]
                        : form.serviceIds.filter((id) => id !== service.id),
                    })
                  }
                />
                {service.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="incident-message">Message for visitors</Label>
        <Textarea
          id="incident-message"
          required
          rows={4}
          maxLength={2000}
          value={form.message}
          onChange={(event) => set({ message: event.target.value })}
        />
      </div>

      {report.isError ? <p role="alert" className="text-destructive text-sm">{report.error.message}</p> : null}

      <DialogFooter>
        <Button type="submit" disabled={report.isPending || !form.title.trim() || !form.message.trim()}>
          Publish incident
        </Button>
      </DialogFooter>
    </form>
  );
}
