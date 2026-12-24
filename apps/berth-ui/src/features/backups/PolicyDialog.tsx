import { useState, type FormEvent, type ReactNode } from 'react';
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
import { Switch } from '@/components/ui/switch';
import { NativeSelect } from '@/features/incidents/NativeSelect';
import { ENGINE_LABELS, WEEKDAYS } from '@/features/backups/backupLabels';
import { useBackupDestinations, useRemoveBackupPolicy, useSaveBackupPolicy } from '@/hooks/useBackups';
import type { BackupEngine, BackupEvery, BackupPolicy, BackupSubject } from '@/interfaces/backups';

export function PolicyDialog({ subject, trigger }: { subject: BackupSubject; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Backups of {subject.name}</DialogTitle>
          <DialogDescription>Runs on {subject.serverName}, also while this panel is down.</DialogDescription>
        </DialogHeader>
        <PolicyForm subject={subject} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function initialPolicy(subject: BackupSubject): BackupPolicy {
  return (
    subject.policy ?? {
      ...subject.suggested,
      every: 'daily',
      hour: 3,
      minute: 0,
      weekday: 0,
      keepDaily: 7,
      keepWeekly: 4,
      keepMonthly: 3,
      verify: true,
      continuous: false,
      destinationIds: [],
    }
  );
}

function NumberField({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const id = `policy-${label.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        min={0}
        max={max}
        value={value}
        onChange={(event) => onChange(Math.min(max, Math.max(0, Math.round(Number(event.target.value) || 0))))}
      />
    </div>
  );
}

function PolicyForm({ subject, onDone }: { subject: BackupSubject; onDone: () => void }) {
  const destinations = useBackupDestinations();
  const save = useSaveBackupPolicy();
  const remove = useRemoveBackupPolicy();
  const [policy, setPolicy] = useState(() => initialPolicy(subject));
  const set = (patch: Partial<BackupPolicy>) => setPolicy((current) => ({ ...current, ...patch }));
  const isPanel = subject.subject === 'panel';
  const time = `${String(policy.hour).padStart(2, '0')}:${String(policy.minute).padStart(2, '0')}`;
  const engines = Object.entries(ENGINE_LABELS).filter(([engine]) => (engine === 'panel') === isPanel);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const continuous = policy.engine === 'postgres' && policy.continuous;
    save.mutate({ subject: subject.subject, policy: { ...policy, continuous } }, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {isPanel ? null : (
        <div className="grid gap-4 sm:grid-cols-2">
          <NativeSelect
            label="What to back up"
            value={policy.engine}
            options={engines}
            onChange={(engine) => set({ engine: engine as BackupEngine })}
          />
          {policy.engine === 'volume' ? null : (
            <NumberField label="Port (0 for the usual one)" value={policy.port} max={65535} onChange={(port) => set({ port })} />
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <NativeSelect
          label="How often"
          value={policy.every ?? 'never'}
          options={[
            ['daily', 'Every day'],
            ['weekly', 'Every week'],
            ['hourly', 'Every hour'],
            ['never', 'Only when asked'],
          ]}
          onChange={(every) => set({ every: every === 'never' ? null : (every as BackupEvery) })}
        />
        {policy.every === 'weekly' ? (
          <NativeSelect
            label="Day"
            value={String(policy.weekday)}
            options={WEEKDAYS.map((day, index) => [String(index), day])}
            onChange={(day) => set({ weekday: Number(day) })}
          />
        ) : null}
        {policy.every === 'hourly' ? (
          <NumberField label="Minute past the hour" value={policy.minute} max={59} onChange={(minute) => set({ minute })} />
        ) : policy.every ? (
          <div className="space-y-1.5">
            <Label htmlFor="policy-time">Server time</Label>
            <Input
              id="policy-time"
              type="time"
              required
              value={time}
              onChange={(event) => {
                const [hour, minute] = event.target.value.split(':').map(Number);
                set({ hour: hour || 0, minute: minute || 0 });
              }}
            />
          </div>
        ) : null}
      </div>

      {policy.every ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Keep the last</legend>
          <div className="grid grid-cols-3 gap-3">
            <NumberField label="Days" value={policy.keepDaily} max={365} onChange={(keepDaily) => set({ keepDaily })} />
            <NumberField label="Weeks" value={policy.keepWeekly} max={104} onChange={(keepWeekly) => set({ keepWeekly })} />
            <NumberField label="Months" value={policy.keepMonthly} max={120} onChange={(keepMonthly) => set({ keepMonthly })} />
          </div>
          <p className="text-muted-foreground text-xs">
            Older scheduled backups are removed. The last good one is always kept, and manual ones are never removed.
          </p>
        </fieldset>
      ) : null}

      <NativeSelect
        label="Restore test after each backup"
        value={policy.verify ? 'local' : 'off'}
        options={[
          ['local', 'On this server'],
          ['off', 'Do not test'],
        ]}
        onChange={(value) => set({ verify: value === 'local' })}
      />
      <p className="text-muted-foreground -mt-2 text-xs">
        Loads the backup into a throwaway copy to prove it restores. Testing on another server, to spare this one, is not
        available yet.
      </p>

      {policy.engine === 'postgres' ? (
        <label className="flex items-start justify-between gap-4 text-sm">
          <span>
            <span className="font-medium">Continuous backup</span>
            <span className="text-muted-foreground block text-xs">
              Records every change as it happens, so you can go back to any minute.
            </span>
          </span>
          <Switch checked={policy.continuous} onCheckedChange={(continuous) => set({ continuous })} />
        </label>
      ) : null}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Copy each backup to</legend>
        {destinations.data?.length ? (
          destinations.data.map((destination) => (
            <label key={destination.id} className="flex items-center justify-between gap-4 text-sm">
              <span className="min-w-0 truncate">{destination.name}</span>
              <Switch
                checked={policy.destinationIds.includes(destination.id)}
                onCheckedChange={(on) =>
                  set({
                    destinationIds: on
                      ? [...policy.destinationIds, destination.id]
                      : policy.destinationIds.filter((id) => id !== destination.id),
                  })
                }
              />
            </label>
          ))
        ) : (
          <p className="text-muted-foreground text-xs">
            No destination yet, so backups stay on {subject.serverName} only. Add one under Destinations.
          </p>
        )}
      </fieldset>

      <DialogFooter>
        {subject.policy ? (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive sm:mr-auto"
            disabled={remove.isPending}
            onClick={() => remove.mutate(subject.subject, { onSuccess: onDone })}
          >
            Remove schedule
          </Button>
        ) : null}
        <Button type="submit" disabled={save.isPending}>
          Save schedule
        </Button>
      </DialogFooter>
    </form>
  );
}
