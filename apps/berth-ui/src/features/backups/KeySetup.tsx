import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSetupBackupKey } from '@/hooks/useBackups';

const PASSWORD_MIN = 12;

export function KeySetup({ canManage }: { canManage: boolean }) {
  const setup = useSetupBackupKey();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const mismatch = again.length > 0 && again !== password;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (password === again) setup.mutate(password);
  };

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle className="text-lg">Set the backup password</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p>
          Every backup is encrypted before it is written. This password opens them, to restore here or on your own
          computer.
        </p>
        <p className="border-warning/30 bg-warning/10 rounded-md border px-3 py-2">
          Berth does not keep this password and cannot reset it. Without it, the backups cannot be opened. Save it in a
          password manager now.
        </p>
        {canManage ? (
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="backup-password">Backup password ({PASSWORD_MIN} characters or more)</Label>
              <Input
                id="backup-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={PASSWORD_MIN}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="backup-password-again">Type it again</Label>
              <Input
                id="backup-password-again"
                type="password"
                autoComplete="new-password"
                required
                aria-invalid={mismatch}
                value={again}
                onChange={(event) => setAgain(event.target.value)}
              />
              {mismatch ? <p className="text-destructive text-xs">The two passwords differ.</p> : null}
            </div>
            <Button type="submit" disabled={setup.isPending || password !== again || password.length < PASSWORD_MIN}>
              {setup.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              Set password
            </Button>
          </form>
        ) : (
          <p className="text-muted-foreground">An owner or admin has to set it.</p>
        )}
      </CardContent>
    </Card>
  );
}
