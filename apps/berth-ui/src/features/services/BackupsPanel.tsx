import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Play, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BackupTable } from '@/features/backups/BackupTable';
import { ImportDialog } from '@/features/backups/ImportDialog';
import { PolicyDialog } from '@/features/backups/PolicyDialog';
import { RestoreDialog } from '@/features/backups/RestoreDialog';
import { scheduleSummary } from '@/features/backups/backupLabels';
import { useBackupKey, useBackupPermissions, useBackups, useRunBackup } from '@/hooks/useBackups';
import type { Backup, BackupSubject } from '@/interfaces/backups';

export function BackupsPanel({ subject }: { subject: BackupSubject }) {
  const key = useBackupKey();
  const backups = useBackups(subject.subject);
  const run = useRunBackup();
  const { canManage, canRun } = useBackupPermissions();
  const [restoring, setRestoring] = useState<Backup | null>(null);
  const [wanted, setWanted] = useState<string | null>(null);
  const imported = wanted ? (backups.data?.find((backup) => backup.id === wanted) ?? null) : null;

  if (key.data && !key.data.configured) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3 text-sm">
          <p>Backups are encrypted, so they need a password before the first one.</p>
          <Button asChild>
            <Link to="/backups">Set the backup password</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <CardTitle className="text-base">Backups</CardTitle>
          <p className="text-muted-foreground text-sm">{scheduleSummary(subject.policy)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManage ? (
            <>
              <ImportDialog
                subject={subject.subject}
                onRestore={setWanted}
                trigger={
                  <Button variant="ghost" size="sm">
                    <Upload aria-hidden="true" /> Import
                  </Button>
                }
              />
              <PolicyDialog
                subject={subject}
                trigger={
                  <Button variant="outline" size="sm">
                    <CalendarClock aria-hidden="true" /> Schedule
                  </Button>
                }
              />
            </>
          ) : null}
          {canRun ? (
            <Button size="sm" disabled={Boolean(subject.unavailable) || run.isPending} onClick={() => run.mutate(subject.subject)}>
              <Play aria-hidden="true" /> Back up now
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        {subject.unavailable ? <p className="text-warning mb-3 text-sm">{subject.unavailable}</p> : null}
        {backups.data?.length ? (
          <BackupTable backups={backups.data} onRestore={setRestoring} />
        ) : (
          <p className="text-muted-foreground text-sm">No backups yet.</p>
        )}
      </CardContent>
      <RestoreDialog
        backup={restoring ?? imported}
        onClose={() => {
          setRestoring(null);
          setWanted(null);
        }}
      />
    </Card>
  );
}
