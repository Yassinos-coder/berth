import { CalendarClock, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PolicyDialog } from '@/features/backups/PolicyDialog';
import { ENGINE_LABELS, scheduleSummary } from '@/features/backups/backupLabels';
import { useBackupPermissions, useRunBackup } from '@/hooks/useBackups';
import { Format } from '@/lib/format';
import type { BackupSubject } from '@/interfaces/backups';

function Health({ subject }: { subject: BackupSubject }) {
  const last = subject.lastBackup;
  if (!last) return <Badge variant="secondary">Never backed up</Badge>;
  if (last.status === 'running') return <Badge variant="secondary">Running now</Badge>;
  if (last.status === 'failed') return <Badge variant="destructive">Last run failed</Badge>;
  if (last.verified === false) return <Badge variant="destructive">Restore test failed</Badge>;
  if (last.copies.some((copy) => !copy.ok)) return <Badge variant="destructive">Copy failed</Badge>;
  return <Badge variant="success">{last.verified ? 'Tested' : 'Backed up'}</Badge>;
}

export function ScheduleList({ subjects }: { subjects: BackupSubject[] }) {
  const { canManage, canRun } = useBackupPermissions();
  const run = useRunBackup();

  return (
    <Card className="py-0">
      <CardContent className="divide-border divide-y p-0">
        {subjects.map((subject) => (
          <div key={subject.subject} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {subject.subject === 'panel' ? (
                  <span className="truncate font-medium">{subject.name}</span>
                ) : (
                  <Link to={`/services/${subject.subject}?tab=backups`} className="truncate font-medium hover:underline">
                    {subject.name}
                  </Link>
                )}
                <Health subject={subject} />
              </div>
              <p className="text-muted-foreground text-sm">
                {ENGINE_LABELS[subject.policy?.engine ?? subject.suggested.engine]} on {subject.serverName}.{' '}
                {scheduleSummary(subject.policy)}.
                {subject.lastSuccessAt ? ` Last good one ${Format.relativeTime(subject.lastSuccessAt)}.` : ''}
              </p>
              {subject.unavailable ? <p className="text-warning text-xs">{subject.unavailable}</p> : null}
            </div>
            <div className="flex shrink-0 gap-2">
              {canRun ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={Boolean(subject.unavailable) || run.isPending || subject.lastBackup?.status === 'running'}
                  onClick={() => run.mutate(subject.subject)}
                >
                  <Play aria-hidden="true" /> Back up now
                </Button>
              ) : null}
              {canManage ? (
                <PolicyDialog
                  subject={subject}
                  trigger={
                    <Button variant={subject.policy ? 'ghost' : 'default'} size="sm">
                      <CalendarClock aria-hidden="true" /> {subject.policy ? 'Edit schedule' : 'Set schedule'}
                    </Button>
                  }
                />
              ) : null}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
