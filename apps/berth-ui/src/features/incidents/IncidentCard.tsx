import { useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { NativeSelect } from '@/features/incidents/NativeSelect';
import { IncidentTimeline } from '@/features/status/IncidentTimeline';
import { INCIDENT_IMPACT, INCIDENT_STATUS } from '@/features/status/statusLabels';
import { useDeleteIncident, usePostIncidentUpdate } from '@/hooks/useStatusQueries';
import { Format } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Incident, IncidentStatus } from '@/interfaces/status';

interface IncidentCardProps {
  incident: Incident;
  serviceNames: string[];
  canPost: boolean;
  canDelete: boolean;
}

export function IncidentCard({ incident, serviceNames, canPost, canDelete }: IncidentCardProps) {
  const remove = useDeleteIncident();
  const resolved = incident.status === 'resolved';
  const [replying, setReplying] = useState(false);

  return (
    <article aria-label={incident.title} className="bg-card space-y-4 rounded-xl border p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="min-w-0 text-base font-semibold break-words">{incident.title}</h3>
            <span className={cn('rounded-md px-2 py-0.5 text-xs font-medium', INCIDENT_IMPACT[incident.impact].tone)}>
              {INCIDENT_IMPACT[incident.impact].label}
            </span>
          </div>
          <p className="text-muted-foreground text-sm">
            {incident.statusPageTitle}
            {serviceNames.length ? ` · ${serviceNames.join(', ')}` : ''}
            {' · '}
            {resolved && incident.resolvedAt
              ? `Resolved ${Format.relativeTime(incident.resolvedAt)}`
              : `Started ${Format.relativeTime(incident.createdAt)}`}
          </p>
        </div>
        {canDelete ? (
          <ConfirmDialog
            title="Delete this incident?"
            description="It disappears from the status page and its history. To close it, post a Resolved update instead."
            confirmLabel="Delete incident"
            onConfirm={() => remove.mutate(incident.id)}
            trigger={
              <Button variant="ghost" size="icon" aria-label={`Delete ${incident.title}`}>
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            }
          />
        ) : null}
      </div>

      <IncidentTimeline updates={incident.updates} />

      {!canPost ? null : replying ? (
        <UpdateForm incident={incident} onDone={() => setReplying(false)} />
      ) : (
        <Button variant="outline" size="sm" onClick={() => setReplying(true)}>
          {resolved ? 'Reopen or add a note' : 'Post update'}
        </Button>
      )}
    </article>
  );
}

function UpdateForm({ incident, onDone }: { incident: Incident; onDone: () => void }) {
  const post = usePostIncidentUpdate();
  const [status, setStatus] = useState<IncidentStatus>(incident.status);
  const [message, setMessage] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    post.mutate({ id: incident.id, status, message }, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit} className="space-y-3 border-t pt-4">
      <div className="max-w-52">
        <NativeSelect label="Status" value={status} options={Object.entries(INCIDENT_STATUS)} onChange={(value) => setStatus(value as IncidentStatus)} />
      </div>
      <Textarea
        aria-label="Update message"
        required
        rows={3}
        maxLength={2000}
        autoFocus
        placeholder="What changed since the last update"
        value={message}
        onChange={(event) => setMessage(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={post.isPending || !message.trim()}>
          {status === 'resolved' ? 'Resolve incident' : 'Publish update'}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
