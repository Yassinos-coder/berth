import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/features/incidents/NativeSelect';
import { useBackupSubjects, useRestoreBackup } from '@/hooks/useBackups';
import { Format } from '@/lib/format';
import type { Backup } from '@/interfaces/backups';

export function RestoreDialog({ backup, onClose }: { backup: Backup | null; onClose: () => void }) {
  return (
    <Dialog open={Boolean(backup)} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>{backup ? <RestoreForm key={backup.id} backup={backup} onDone={onClose} /> : null}</DialogContent>
    </Dialog>
  );
}

function RestoreForm({ backup, onDone }: { backup: Backup; onDone: () => void }) {
  const subjects = useBackupSubjects();
  const restore = useRestoreBackup();
  const [password, setPassword] = useState('');
  const [pointInTime, setPointInTime] = useState('');
  const targets = (subjects.data ?? []).filter(
    (subject) =>
      subject.serverId === backup.serverId && (subject.policy?.engine ?? subject.suggested.engine) === backup.engine,
  );
  const [chosen, setChosen] = useState(backup.subject);
  const target = targets.find((subject) => subject.subject === chosen) ?? targets[0];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!target) return;
    restore.mutate(
      {
        id: backup.id,
        password,
        targetServiceId: target.subject,
        pointInTime: pointInTime ? new Date(pointInTime).toISOString() : undefined,
      },
      { onSuccess: onDone },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Restore {backup.serviceName}</DialogTitle>
        <DialogDescription>
          From {Format.dateTime(backup.startedAt)}. What is there now is replaced. A safety backup is taken first.
        </DialogDescription>
      </DialogHeader>

      {targets.length > 1 ? (
        <NativeSelect
          label="Restore into"
          value={target?.subject ?? ''}
          options={targets.map((subject) => [subject.subject, subject.name])}
          onChange={setChosen}
        />
      ) : null}
      {subjects.data && !target ? (
        <p className="text-destructive text-sm">
          No service on this server can take this backup. Create one of the same kind, or download the file.
        </p>
      ) : null}

      {backup.format === 'basebackup' ? (
        <div className="space-y-1.5">
          <Label htmlFor="restore-moment">Go back to (leave empty for the latest moment)</Label>
          <Input
            id="restore-moment"
            type="datetime-local"
            step={1}
            value={pointInTime}
            onChange={(event) => setPointInTime(event.target.value)}
          />
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="restore-password">Backup password</Label>
        <Input
          id="restore-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="destructive" disabled={restore.isPending || !target}>
          {restore.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          Restore and replace
        </Button>
      </DialogFooter>
    </form>
  );
}
