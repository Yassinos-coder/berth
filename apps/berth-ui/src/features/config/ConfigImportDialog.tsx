import { useState } from 'react';
import { FileCode2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ConfigIssueList } from '@/features/config/ConfigIssueList';
import { ConfigSecretsFields } from '@/features/config/ConfigSecretsFields';
import { ConfigStackReview } from '@/features/config/ConfigStackReview';
import { ConfigStackRules } from '@/features/config/configStackRules';
import { useCreateConfigStack, usePreviewConfig } from '@/hooks/useConfigMutations';
import { useServers } from '@/hooks/useServersQueries';
import { notify } from '@/lib/toast';

const PLACEHOLDER = `{
  "$schema": "https://yassinos-coder.github.io/berth/schema/v1.json",
  "services": {
    "db": { "template": "postgres" },
    "cache": { "image": "redis:7", "resources": { "memoryMb": 256 } }
  }
}`;

/**
 * Deploys a pasted berth.json. Without a repository, the services must use
 * an image or a template; re-sync later by pasting the updated file.
 */
export function ConfigImportDialog() {
  const [open, setOpen] = useState(false);
  const [document, setDocument] = useState('');
  const [serverId, setServerId] = useState('');
  const [name, setName] = useState('');
  const [skipped, setSkipped] = useState<Record<string, boolean>>({});
  const [secrets, setSecrets] = useState<Record<string, Record<string, string>>>({});
  const servers = useServers();
  const preview = usePreviewConfig();
  const createStack = useCreateConfigStack();

  const detection = preview.data;
  const valid = Boolean(detection && detection.errors.length === 0 && detection.services.length > 0);
  const single = valid && detection?.mode === 'single' ? detection.services[0] : undefined;
  const choices = { skipped, secrets, name };

  const reset = () => {
    preview.reset();
    setSkipped({});
    setSecrets({});
  };

  const deploy = () => {
    if (!detection || !valid) return;
    if (!serverId) return notify.warn('Pick a server to deploy on');
    if (single && !name.trim()) return notify.warn('Give your service a name');
    const problem = ConfigStackRules.problem(detection.services, choices);
    if (problem) return notify.warn(problem);
    createStack.mutate(
      { serverId, document, services: ConfigStackRules.services(detection.services, choices) },
      {
        onSuccess: () => {
          setOpen(false);
          setDocument('');
          reset();
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <FileCode2 className="size-4" aria-hidden="true" /> Paste berth.json
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Deploy from berth.json</DialogTitle>
          <DialogDescription>
            For image and template services. Services built from a repository follow the berth.json in that repository
            instead: pick the repo under New service.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="config-document">berth.json</Label>
            <Textarea
              id="config-document"
              className="min-h-56 font-mono text-xs"
              value={document}
              onChange={(event) => {
                setDocument(event.target.value);
                if (detection) reset();
              }}
              placeholder={PLACEHOLDER}
              spellCheck={false}
            />
          </div>

          {!detection ? (
            <Button
              variant="outline"
              disabled={!document.trim() || preview.isPending}
              onClick={() => preview.mutate(document)}
            >
              {preview.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              Check file
            </Button>
          ) : null}

          {detection ? <ConfigIssueList issues={detection.errors} tone="error" /> : null}
          {detection && valid ? <ConfigIssueList issues={detection.warnings} tone="warning" /> : null}

          {single ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="config-name">Service name</Label>
                <Input id="config-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="my-service" />
              </div>
              <ConfigSecretsFields
                names={single.config.secrets ?? []}
                values={secrets[''] ?? {}}
                onChange={(key, value) => setSecrets((current) => ({ ...current, '': { ...current[''], [key]: value } }))}
                idPrefix="paste-secret"
              />
            </div>
          ) : null}

          {valid && detection?.mode === 'multi' ? (
            <>
              <ConfigStackReview
                entries={detection.services}
                skipped={skipped}
                onSkipChange={(key, skip) => setSkipped((current) => ({ ...current, [key]: skip }))}
                secrets={secrets}
                onSecretChange={(key, secret, value) =>
                  setSecrets((current) => ({ ...current, [key]: { ...current[key], [secret]: value } }))
                }
              />
              {ConfigStackRules.dependencyWarnings(detection.services, skipped).map((warning) => (
                <p key={warning} className="text-warning text-xs">
                  {warning}
                </p>
              ))}
            </>
          ) : null}

          {valid ? (
            <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="config-server">Target server</Label>
                <Select value={serverId} onValueChange={setServerId}>
                  <SelectTrigger id="config-server" className="w-full">
                    <SelectValue placeholder="Select a server" />
                  </SelectTrigger>
                  <SelectContent>
                    {(servers.data ?? [])
                      .filter((server) => server.status !== 'enrolling')
                      .map((server) => (
                        <SelectItem key={server.id} value={server.id}>
                          {server.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={deploy} disabled={createStack.isPending}>
                {createStack.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                Deploy
              </Button>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
