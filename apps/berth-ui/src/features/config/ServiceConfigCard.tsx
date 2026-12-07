import { useState } from 'react';
import { FileCode2, Link2, Loader2, RefreshCw, RotateCcw, TriangleAlert, Unlink } from 'lucide-react';
import type { ConfigValue } from '@berth/config';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { CopyButton } from '@/components/shared/CopyButton';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useServiceConfig } from '@/hooks/useConfigQueries';
import {
  useExportConfig,
  useLinkConfig,
  useRevertConfig,
  useSyncConfigStack,
  useUnlinkConfig,
} from '@/hooks/useConfigMutations';
import type { Service } from '@/interfaces';
import { Format } from '@/lib/format';

function formatValue(value: ConfigValue): string {
  if (value === undefined) return 'not set';
  if (typeof value === 'string') return value === '' ? '(empty)' : value;
  return JSON.stringify(value);
}

/**
 * The berth.json state of a service: which file it follows, the settings
 * changed in the panel (overrides) and the way back to the file.
 */
export function ServiceConfigCard({ service }: { service: Service }) {
  const status = useServiceConfig(service.id);
  const revert = useRevertConfig(service.id);
  const sync = useSyncConfigStack(service.id);
  const link = useLinkConfig(service.id);
  const unlink = useUnlinkConfig(service.id);
  const exporter = useExportConfig(service.id);
  const [linkPath, setLinkPath] = useState('');

  const isGit = service.source.kind === 'git';
  const data = status.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <FileCode2 className="size-4" aria-hidden="true" /> Config as code
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {status.isLoading ? <Skeleton className="h-16 w-full" /> : null}

        {data?.linked && data.stack ? (
          <>
            <div className="space-y-1">
              <p>
                Follows <span className="font-mono font-medium">{data.stack.path}</span>
                {data.key ? (
                  <>
                    {' '}
                    as <span className="font-mono">{data.key}</span>
                  </>
                ) : null}
                {data.stack.repo ? (
                  <span className="text-muted-foreground">
                    {' '}
                    in {data.stack.repo}@{data.stack.branch}
                  </span>
                ) : (
                  <span className="text-muted-foreground"> (pasted file)</span>
                )}
              </p>
              <p className="text-muted-foreground text-xs">
                {data.stack.lastSha ? `Read at ${Format.commit(data.stack.lastSha)}` : 'Not read from a commit yet'}
                {data.stack.lastAppliedAt ? ` · applied ${Format.relativeTime(data.stack.lastAppliedAt)}` : ''}
                {data.stack.repo ? ' · re-read on every push and redeploy' : ''}
              </p>
            </div>

            {data.stack.lastError ? (
              <p className="border-destructive/40 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-xs">
                {data.stack.lastError}
              </p>
            ) : null}
            {!data.inFile ? (
              <p className="border-warning/40 bg-warning/10 text-warning rounded-lg border px-3 py-2 text-xs">
                The file no longer declares this service. It keeps its current settings until you add it back or unlink it.
              </p>
            ) : null}
            {data.missingSecrets.length > 0 ? (
              <p className="border-warning/40 bg-warning/10 text-warning rounded-lg border px-3 py-2 text-xs">
                berth.json names secrets with no value yet: {data.missingSecrets.join(', ')}. Set them under Variables.
              </p>
            ) : null}

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">
                  {data.overrides.length === 0
                    ? 'Matches berth.json'
                    : `${data.overrides.length} setting${data.overrides.length === 1 ? '' : 's'} changed in Berth`}
                </p>
                {data.overrides.length > 0 ? (
                  <Button size="sm" variant="outline" disabled={revert.isPending} onClick={() => revert.mutate(undefined)}>
                    <RotateCcw className="size-4" aria-hidden="true" /> Revert all
                  </Button>
                ) : null}
              </div>
              {data.overrides.length > 0 ? (
                <>
                  <p className="text-muted-foreground flex items-start gap-1.5 text-xs">
                    <TriangleAlert className="text-warning mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    These values win over berth.json, but the file was not changed. Copy the updated file into your
                    repository, or revert to the file's values.
                  </p>
                  <ul className="divide-y rounded-lg border">
                    {data.overrides.map((override) => (
                      <li key={override.path} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <div className="min-w-0 text-xs">
                          <p className="font-mono font-medium">{override.path}</p>
                          <p className="text-muted-foreground truncate font-mono">
                            {formatValue(override.fileValue)} → {formatValue(override.currentValue)}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={revert.isPending}
                          onClick={() => revert.mutate([override.path])}
                          aria-label={`Revert ${override.path} to the berth.json value`}
                        >
                          <RotateCcw className="size-3.5" aria-hidden="true" /> Revert
                        </Button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2 border-t pt-4">
              {data.stack.repo ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={sync.isPending}
                  onClick={() => sync.mutate({ stackId: data.stack!.id })}
                >
                  {sync.isPending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="size-4" aria-hidden="true" />
                  )}
                  Sync now
                </Button>
              ) : null}
              <Button size="sm" variant="outline" disabled={exporter.isPending} onClick={() => exporter.mutate()}>
                <FileCode2 className="size-4" aria-hidden="true" /> {data.overrides.length > 0 ? 'Updated berth.json' : 'Show berth.json'}
              </Button>
              <ConfirmDialog
                trigger={
                  <Button size="sm" variant="ghost">
                    <Unlink className="size-4" aria-hidden="true" /> Unlink
                  </Button>
                }
                title="Stop following berth.json?"
                description="The service keeps the settings it has now. Pushes stop changing its settings from the file."
                confirmLabel="Unlink"
                isPending={unlink.isPending}
                onConfirm={() => unlink.mutate()}
              />
            </div>
          </>
        ) : null}

        {data && !data.linked ? (
          <>
            <p className="text-muted-foreground text-xs">
              This service is configured in Berth only. Export its settings as a berth.json to keep them in version control
              {isGit ? ', then link the service so each push applies the file.' : '.'}
            </p>
            {isGit ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="config-link-path" className="text-xs">
                    File in the repository
                  </Label>
                  <Input
                    id="config-link-path"
                    placeholder={service.source.kind === 'git' && service.source.build?.rootDirectory ? `${service.source.build.rootDirectory}/berth.json` : 'berth.json'}
                    value={linkPath}
                    onChange={(event) => setLinkPath(event.target.value)}
                    className="font-mono"
                  />
                </div>
                <Button size="sm" disabled={link.isPending} onClick={() => link.mutate(linkPath.trim() || undefined)}>
                  {link.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Link2 className="size-4" aria-hidden="true" />}
                  Link to berth.json
                </Button>
              </div>
            ) : null}
            <Button size="sm" variant="outline" disabled={exporter.isPending} onClick={() => exporter.mutate()}>
              <FileCode2 className="size-4" aria-hidden="true" /> Export as berth.json
            </Button>
          </>
        ) : null}

        {exporter.data ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-xs">{exporter.data.path}</p>
              <CopyButton value={exporter.data.text} label="Copy" />
            </div>
            <pre className="bg-muted max-h-80 overflow-auto rounded-lg p-3 font-mono text-xs">{exporter.data.text}</pre>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
