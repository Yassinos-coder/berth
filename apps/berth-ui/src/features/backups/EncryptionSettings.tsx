import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { openBackupFile } from '@/features/backups/openBackupFile';
import { useBackupKey, useBackupPermissions, useChangeBackupPassword } from '@/hooks/useBackups';
import { Format } from '@/lib/format';

function ChangePassword() {
  const change = useChangeBackupPassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    change.mutate(
      { current, next },
      {
        onSuccess: () => {
          setCurrent('');
          setNext('');
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="password-current">Current password</Label>
        <Input id="password-current" type="password" autoComplete="current-password" required value={current} onChange={(event) => setCurrent(event.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password-next">New password (12 characters or more)</Label>
        <Input id="password-next" type="password" autoComplete="new-password" required minLength={12} value={next} onChange={(event) => setNext(event.target.value)} />
      </div>
      <p className="text-muted-foreground text-xs">
        Backups made before the change open with either password inside Berth, but a file you already downloaded still
        needs the old one.
      </p>
      <Button type="submit" variant="outline" disabled={change.isPending}>
        Change password
      </Button>
    </form>
  );
}

function OpenFile() {
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const { name, blob } = await openBackupFile(file, password);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = name;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="open-file">Downloaded backup (.berth.tar)</Label>
        <Input id="open-file" type="file" accept=".tar" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="open-password">Backup password</Label>
        <Input id="open-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
      </div>
      {error ? <p className="text-destructive text-xs">{error}</p> : null}
      <Button type="submit" disabled={busy || !file}>
        {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
        Decrypt and save
      </Button>
      <p className="text-muted-foreground text-xs">
        This happens in your browser. For very large files, or without this panel, use{' '}
        <code>berth backup open &lt;file&gt;</code>.
      </p>
    </form>
  );
}

export function EncryptionSettings() {
  const { canManage } = useBackupPermissions();
  const key = useBackupKey();
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Backup password</CardTitle>
          {key.data?.createdAt ? (
            <p className="text-muted-foreground text-sm">Set {Format.relativeTime(key.data.createdAt)}. It cannot be recovered if lost.</p>
          ) : null}
        </CardHeader>
        <CardContent>{canManage ? <ChangePassword /> : <p className="text-muted-foreground text-sm">Owners and admins can change it.</p>}</CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Open an encrypted file</CardTitle>
          <p className="text-muted-foreground text-sm">Turns a download back into a plain dump.</p>
        </CardHeader>
        <CardContent>
          <OpenFile />
        </CardContent>
      </Card>
    </div>
  );
}
