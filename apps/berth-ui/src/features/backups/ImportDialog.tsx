import { useState, type FormEvent, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/features/incidents/NativeSelect';
import { useBackupSubjects, useImportBackup } from '@/hooks/useBackups';
import { backupsService } from '@/services/backupsService';

interface Imported {
  backupId: string;
  encrypted: boolean;
}

/** Uploads a file into the list. An encrypted one then asks for its password before it can be used. */
export function ImportDialog({
  trigger,
  subject,
  onRestore,
}: {
  trigger: ReactNode;
  subject?: string;
  onRestore: (backupId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <ImportSteps
          subject={subject}
          onDone={(restoreId) => {
            setOpen(false);
            if (restoreId) onRestore(restoreId);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function ImportSteps({ subject, onDone }: { subject?: string; onDone: (restoreId?: string) => void }) {
  const [imported, setImported] = useState<Imported | null>(null);
  if (imported?.encrypted) return <Unlock backupId={imported.backupId} onDone={onDone} />;
  return <Upload subject={subject} onImported={(result) => (result.encrypted ? setImported(result) : onDone(result.backupId))} />;
}

function Upload({ subject, onImported }: { subject?: string; onImported: (result: Imported) => void }) {
  const subjects = useBackupSubjects();
  const upload = useImportBackup();
  const choices = (subjects.data ?? []).filter((candidate) => candidate.subject !== 'panel');
  const [chosen, setChosen] = useState(subject ?? '');
  const [file, setFile] = useState<File | null>(null);
  const target = choices.find((candidate) => candidate.subject === chosen) ?? choices[0];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (file && target) upload.mutate({ subject: target.subject, file }, { onSuccess: onImported });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Import a backup</DialogTitle>
        <DialogDescription>
          A file downloaded from Berth, or a plain dump from elsewhere (.sql, .sql.gz, Postgres custom format, mongo
          archive). Plain files are encrypted on arrival. Nothing is restored yet.
        </DialogDescription>
      </DialogHeader>
      {subject ? null : (
        <NativeSelect
          label="It belongs to"
          value={target?.subject ?? ''}
          options={choices.map((candidate) => [candidate.subject, `${candidate.name} (${candidate.serverName})`])}
          onChange={setChosen}
        />
      )}
      <div className="space-y-1.5">
        <Label htmlFor="import-file">File</Label>
        <Input id="import-file" type="file" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      </div>
      <DialogFooter>
        <Button type="submit" disabled={!file || !target || upload.isPending}>
          {upload.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          {upload.isPending ? 'Uploading, keep this open' : 'Import'}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Unlock({ backupId, onDone }: { backupId: string; onDone: (restoreId?: string) => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setChecking(true);
    setError('');
    try {
      await backupsService.checkPassword(backupId, password);
      onDone(backupId);
    } catch (failure) {
      setError((failure as Error).message);
      setChecking(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>This backup is encrypted</DialogTitle>
        <DialogDescription>
          Enter the password it was made with. The file stays encrypted on the server; the password is only used to open
          it.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-1.5">
        <Label htmlFor="unlock-password">Backup password</Label>
        <Input
          id="unlock-password"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
          aria-invalid={Boolean(error)}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error ? <p className="text-destructive text-xs">{error}</p> : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onDone()}>
          Later
        </Button>
        <Button type="submit" disabled={checking || !password}>
          {checking ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          Unlock
        </Button>
      </DialogFooter>
    </form>
  );
}
