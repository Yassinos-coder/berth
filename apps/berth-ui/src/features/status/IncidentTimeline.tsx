import { INCIDENT_STATUS } from '@/features/status/statusLabels';
import { Format } from '@/lib/format';
import type { IncidentUpdate } from '@/interfaces/status';

/** Newest first, so the latest word is read first. */
export function IncidentTimeline({ updates }: { updates: IncidentUpdate[] }) {
  return (
    <ol className="space-y-3">
      {updates.map((update) => (
        <li key={update.id} className="grid gap-0.5 sm:grid-cols-[8rem_1fr] sm:gap-4">
          <p className="text-sm font-medium">{INCIDENT_STATUS[update.status]}</p>
          <div className="min-w-0">
            <p className="text-sm break-words whitespace-pre-line">{update.message}</p>
            <time dateTime={update.createdAt} className="text-muted-foreground text-xs">
              {Format.dateTime(update.createdAt)}
            </time>
          </div>
        </li>
      ))}
    </ol>
  );
}
