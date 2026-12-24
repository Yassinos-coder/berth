import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SCRIPT_KINDS, SETTINGS_KINDS, type StartupScript } from '@/features/services/databaseOptions';

export function DatabaseSetupFields({
  kind,
  settings,
  onSettings,
  scripts,
  onScripts,
}: {
  kind: string;
  settings: string;
  onSettings: (value: string) => void;
  scripts: StartupScript[];
  onScripts: (scripts: StartupScript[]) => void;
}) {
  const add = async (files: File[]) => {
    const read = await Promise.all(files.map(async (file) => ({ name: file.name, content: await file.text() })));
    onScripts([...scripts.filter((script) => !read.some((added) => added.name === script.name)), ...read]);
  };

  return (
    <>
      {SETTINGS_KINDS.has(kind) ? (
        <div className="border-primary/20 space-y-1.5 border-t pt-3">
          <Label htmlFor="db-settings">Server settings (optional)</Label>
          <Textarea
            id="db-settings"
            value={settings}
            onChange={(event) => onSettings(event.target.value)}
            placeholder={kind === 'postgres' || kind === 'timescaledb' ? 'max_connections=200' : 'name=value'}
            spellCheck={false}
            className="font-mono"
          />
          <p className="text-muted-foreground text-xs">One name=value per line. You can change these later.</p>
        </div>
      ) : null}
      {SCRIPT_KINDS.has(kind) ? (
        <div className="border-primary/20 space-y-1.5 border-t pt-3">
          <Label htmlFor="db-scripts">Startup scripts (optional)</Label>
          <Input
            id="db-scripts"
            type="file"
            multiple
            accept=".sql,.sh,.js"
            onChange={(event) => {
              void add([...(event.target.files ?? [])]);
              event.target.value = '';
            }}
          />
          <p className="text-muted-foreground text-xs">
            .sql, .sh or .js files, run in name order when the database is first created and never again.
          </p>
          <ul>
            {scripts.map((script) => (
              <li key={script.name} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate font-mono">{script.name}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${script.name}`}
                  onClick={() => onScripts(scripts.filter((other) => other.name !== script.name))}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}
