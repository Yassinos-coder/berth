import { KeyRound } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** Value inputs for the secret names a berth.json declares; the values never go in the file. */
export function ConfigSecretsFields({
  names,
  values,
  onChange,
  idPrefix,
}: {
  names: string[];
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  idPrefix: string;
}) {
  if (names.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <KeyRound className="size-3.5" aria-hidden="true" />
        berth.json names these secrets. Their values are stored encrypted in Berth, never in the file.
      </p>
      {names.map((key) => (
        <div key={key} className="grid gap-1.5 sm:grid-cols-[minmax(0,12rem)_1fr] sm:items-center">
          <Label htmlFor={`${idPrefix}-${key}`} className="font-mono text-xs">
            {key}
          </Label>
          <Input
            id={`${idPrefix}-${key}`}
            type="password"
            autoComplete="off"
            value={values[key] ?? ''}
            onChange={(event) => onChange(key, event.target.value)}
            placeholder="Value"
          />
        </div>
      ))}
    </div>
  );
}
