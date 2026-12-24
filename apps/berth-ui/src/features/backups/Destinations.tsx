import { useState, type FormEvent } from 'react';
import { Copy, Loader2, Plus, ServerCog, Trash2 } from 'lucide-react';
import { EmptyState } from '@/components/shared/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/features/incidents/NativeSelect';
import {
  useBackupDestinations,
  useBackupPermissions,
  useCreateDestination,
  useForgetDestinationHost,
  useRemoveDestination,
  useTestDestination,
} from '@/hooks/useBackups';
import { notify } from '@/lib/toast';
import type { BackupDestination, BackupDestinationInput } from '@/interfaces/backups';

function Field({
  id,
  label,
  value,
  onChange,
  ...input
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: string;
  placeholder?: string;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} autoComplete="off" {...input} />
    </div>
  );
}

function AddForm({ onDone }: { onDone: () => void }) {
  const create = useCreateDestination();
  const [form, setForm] = useState<BackupDestinationInput>({ name: '', kind: 'sftp', port: 22 });
  const set = (patch: Partial<BackupDestinationInput>) => setForm((current) => ({ ...current, ...patch }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate(form, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Add a destination</DialogTitle>
        <DialogDescription>Backups arrive there already encrypted.</DialogDescription>
      </DialogHeader>
      <NativeSelect
        label="Type"
        value={form.kind}
        options={[
          ['sftp', 'Another server (SFTP)'],
          ['s3', 'S3 compatible bucket'],
        ]}
        onChange={(kind) => set({ kind: kind as 'sftp' | 's3' })}
      />
      <Field id="destination-name" label="Name" required value={form.name} onChange={(name) => set({ name })} />
      {form.kind === 'sftp' ? (
        <>
          <div className="grid grid-cols-[1fr_6rem] gap-3">
            <Field id="destination-host" label="Host" required value={form.host ?? ''} onChange={(host) => set({ host })} />
            <Field
              id="destination-port"
              label="Port"
              type="number"
              value={String(form.port ?? 22)}
              onChange={(port) => set({ port: Number(port) || 22 })}
            />
          </div>
          <Field
            id="destination-user"
            label="User"
            required
            value={form.username ?? ''}
            onChange={(username) => set({ username })}
          />
          <Field
            id="destination-path"
            label="Folder"
            placeholder="berth-backups"
            value={form.path ?? ''}
            onChange={(path) => set({ path })}
          />
          <p className="text-muted-foreground text-xs">
            Berth makes its own key for this server. After adding, you copy the public key to the other server.
          </p>
        </>
      ) : (
        <>
          <Field
            id="destination-endpoint"
            label="Endpoint"
            required
            placeholder="https://s3.example.com"
            value={form.endpoint ?? ''}
            onChange={(endpoint) => set({ endpoint })}
          />
          <Field id="destination-bucket" label="Bucket" required value={form.bucket ?? ''} onChange={(bucket) => set({ bucket })} />
          <Field
            id="destination-access"
            label="Access key ID"
            required
            value={form.accessKeyId ?? ''}
            onChange={(accessKeyId) => set({ accessKeyId })}
          />
          <Field
            id="destination-secret"
            label="Secret access key"
            type="password"
            required
            value={form.secretAccessKey ?? ''}
            onChange={(secretAccessKey) => set({ secretAccessKey })}
          />
        </>
      )}
      <DialogFooter>
        <Button type="submit" disabled={create.isPending}>
          Add destination
        </Button>
      </DialogFooter>
    </form>
  );
}

function Row({ destination }: { destination: BackupDestination }) {
  const { canManage } = useBackupPermissions();
  const test = useTestDestination();
  const forget = useForgetDestinationHost();
  const remove = useRemoveDestination();
  const [confirming, setConfirming] = useState(false);

  const copy = () => {
    void navigator.clipboard.writeText(destination.publicKey).then(() => notify.success('Public key copied'));
  };

  return (
    <div className="space-y-3 p-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-medium">{destination.name}</span>
            {destination.testedAt ? (
              destination.testError ? (
                <Badge variant="destructive">Not reachable</Badge>
              ) : (
                <Badge variant="success">Connected</Badge>
              )
            ) : (
              <Badge variant="secondary">Not tested</Badge>
            )}
          </div>
          <p className="text-muted-foreground truncate text-sm">
            {destination.kind === 'sftp'
              ? `${destination.username}@${destination.host}:${destination.port}, folder ${destination.path || 'berth-backups'}`
              : `${destination.bucket} at ${destination.endpoint}`}
          </p>
        </div>
        {canManage ? (
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" size="sm" disabled={test.isPending} onClick={() => test.mutate(destination.id)}>
              {test.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              Test
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Remove ${destination.name}`}
              onClick={() => setConfirming(true)}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </div>

      {destination.testError ? <p className="text-destructive text-xs">{destination.testError}</p> : null}

      {destination.kind === 'sftp' ? (
        <div className="space-y-1.5">
          <p className="text-muted-foreground text-xs">
            Add this line to <code>~/.ssh/authorized_keys</code> of {destination.username} on that server, then test.
          </p>
          <div className="flex items-center gap-2">
            <code className="bg-muted min-w-0 flex-1 overflow-x-auto rounded-md px-3 py-2 text-xs whitespace-nowrap">
              {destination.publicKey}
            </code>
            <Button variant="outline" size="icon" aria-label="Copy public key" onClick={copy}>
              <Copy aria-hidden="true" />
            </Button>
          </div>
          {destination.hostFingerprint ? (
            <p className="text-muted-foreground text-xs break-all">
              Server identity: {destination.hostFingerprint}.{' '}
              {canManage ? (
                <button type="button" className="underline" onClick={() => forget.mutate(destination.id)}>
                  Forget it (only if you rebuilt that server)
                </button>
              ) : null}
            </p>
          ) : null}
        </div>
      ) : null}

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {destination.name}?</DialogTitle>
            <DialogDescription>
              Schedules stop sending copies there. Files already on it are not deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate(destination.id)}>
              Remove destination
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function Destinations() {
  const { canManage } = useBackupPermissions();
  const destinations = useBackupDestinations();
  const [adding, setAdding] = useState(false);
  const add = canManage ? (
    <Button onClick={() => setAdding(true)}>
      <Plus aria-hidden="true" /> Add destination
    </Button>
  ) : null;

  return (
    <div className="space-y-4">
      {destinations.data?.length ? (
        <>
          <div className="flex justify-end">{add}</div>
          <Card className="py-0">
            <CardContent className="divide-border divide-y p-0">
              {destinations.data.map((destination) => (
                <Row key={destination.id} destination={destination} />
              ))}
            </CardContent>
          </Card>
        </>
      ) : (
        <EmptyState
          icon={ServerCog}
          title="Backups only exist on the server they were taken on"
          description="If that server is lost, so are they. Add a second server or a bucket to receive a copy of each one."
          action={add}
        />
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <AddForm onDone={() => setAdding(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
