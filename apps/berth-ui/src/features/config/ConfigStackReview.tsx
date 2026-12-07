import { Box, Database, GitBranch } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ConfigSecretsFields } from '@/features/config/ConfigSecretsFields';
import type { ConfigEntry } from '@/interfaces';
import { cn } from '@/lib/utils';

function sourceOf(entry: ConfigEntry): { icon: typeof Box; label: string } {
  if (entry.config.template) return { icon: Database, label: `template ${entry.config.template}` };
  if (entry.config.image) return { icon: Box, label: entry.config.image };
  return { icon: GitBranch, label: entry.config.build?.rootDirectory ? `repo · ${entry.config.build.rootDirectory}` : 'repo' };
}

/** The services of a multi-service berth.json, each one skippable, with its secret inputs. */
export function ConfigStackReview({
  entries,
  skipped,
  onSkipChange,
  secrets,
  onSecretChange,
}: {
  entries: ConfigEntry[];
  skipped: Record<string, boolean>;
  onSkipChange: (key: string, skip: boolean) => void;
  secrets: Record<string, Record<string, string>>;
  onSecretChange: (key: string, name: string, value: string) => void;
}) {
  return (
    <ul className="divide-y rounded-lg border">
      {entries.map((entry) => {
        const key = entry.key ?? '';
        const source = sourceOf(entry);
        const deploy = !skipped[key];
        return (
          <li key={key} className={cn('space-y-3 p-4', !deploy && 'opacity-60')}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <source.icon className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-mono text-sm font-medium">{key}</p>
                  <p className="text-muted-foreground truncate text-xs">{source.label}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Switch id={`deploy-${key}`} checked={deploy} onCheckedChange={(checked) => onSkipChange(key, !checked)} />
                <Label htmlFor={`deploy-${key}`} className="cursor-pointer text-xs">
                  Deploy
                </Label>
              </div>
            </div>
            {entry.dependencies.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-muted-foreground">Uses variables from</span>
                {entry.dependencies.map((dependency) => (
                  <Badge key={dependency} variant={skipped[dependency] ? 'warning' : 'secondary'} className="font-mono">
                    {dependency}
                  </Badge>
                ))}
              </div>
            ) : null}
            {deploy ? (
              <ConfigSecretsFields
                names={entry.config.secrets ?? []}
                values={secrets[key] ?? {}}
                onChange={(name, value) => onSecretChange(key, name, value)}
                idPrefix={`secret-${key}`}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
