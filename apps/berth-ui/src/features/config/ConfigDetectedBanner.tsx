import { FileCode2, Loader2, TriangleAlert } from 'lucide-react';
import { CopyButton } from '@/components/shared/CopyButton';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { ConfigIssueList } from '@/features/config/ConfigIssueList';
import type { ConfigDraftChange } from '@/features/config/configDraftRules';
import type { ConfigDetection } from '@/interfaces';
import { cn } from '@/lib/utils';

/**
 * Shows the berth.json found in the repository, lets the user deploy from it
 * or ignore it, and warns that form changes are not written back to the file.
 */
export function ConfigDetectedBanner({
  detection,
  loading,
  enabled,
  onEnabledChange,
  changes,
  updatedText,
}: {
  detection: ConfigDetection | undefined;
  loading: boolean;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  changes: ConfigDraftChange[];
  updatedText: string | undefined;
}) {
  if (loading) {
    return (
      <p className="text-muted-foreground flex items-center gap-2 text-xs">
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> Looking for berth.json…
      </p>
    );
  }
  if (!detection?.found) return null;

  const valid = detection.errors.length === 0;
  const count = detection.services.length;

  return (
    <section aria-label="berth.json" className="bg-accent/40 space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="bg-primary/15 text-primary flex size-8 shrink-0 items-center justify-center rounded-md">
            <FileCode2 className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium">{valid ? 'berth.json detected' : 'berth.json has errors'}</p>
            <p className="text-muted-foreground truncate font-mono text-xs">
              {detection.path}
              {detection.sha ? ` @ ${detection.sha.slice(0, 7)}` : ''}
              {valid && detection.mode === 'multi' ? ` · ${count} services` : ''}
            </p>
          </div>
        </div>
        {valid ? (
          <div className="flex items-center gap-2">
            <Switch id="use-config" checked={enabled} onCheckedChange={onEnabledChange} />
            <Label htmlFor="use-config" className="cursor-pointer text-sm">
              Deploy using berth.json
            </Label>
          </div>
        ) : null}
      </div>

      <ConfigIssueList issues={detection.errors} tone="error" />
      {!valid ? (
        <p className="text-muted-foreground text-xs">Fix the file and push, or fill in the settings below by hand.</p>
      ) : null}
      {enabled ? <ConfigIssueList issues={detection.warnings} tone="warning" /> : null}

      {valid && enabled && detection.mode === 'single' ? (
        <p className="text-muted-foreground text-xs">
          Settings below are prefilled from the file. The service follows it: each push re-reads berth.json at that commit.
        </p>
      ) : null}

      {enabled && changes.length > 0 ? (
        <div className="border-warning/40 bg-warning/10 space-y-2 rounded-lg border px-3 py-2.5 text-xs">
          <p className="text-warning flex items-center gap-1.5 font-medium">
            <TriangleAlert className="size-3.5" aria-hidden="true" /> These settings differ from berth.json
          </p>
          <p className="text-foreground/80">
            Berth deploys your values as overrides and keeps them over the file, but it does not edit berth.json. Update
            the file in your repository too so it stays the source of truth.
          </p>
          <ul className="space-y-1">
            {changes.map((change) => (
              <li key={change.path} className={cn(change.blocked && 'text-destructive')}>
                <span className="font-medium">{change.label}</span>: <span className="font-mono">{change.fileValue}</span> →{' '}
                <span className="font-mono">{change.formValue}</span>
                {change.blocked ? ' (berth.json sets this; remove it from the file to change it here)' : null}
              </li>
            ))}
          </ul>
          {updatedText ? <CopyButton value={updatedText} label="Copy updated berth.json" /> : null}
        </div>
      ) : null}
    </section>
  );
}
