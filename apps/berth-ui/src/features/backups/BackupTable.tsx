import { useState } from 'react';
import { Download, Loader2, RotateCcw, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { fileSize, TRIGGER_LABELS } from '@/features/backups/backupLabels';
import { useBackupPermissions, useDeleteBackup } from '@/hooks/useBackups';
import { backupsService } from '@/services/backupsService';
import { Format } from '@/lib/format';
import type { Backup } from '@/interfaces/backups';

function State({ backup }: { backup: Backup }) {
  if (backup.restore?.state === 'running') {
    return (
      <Badge variant="secondary">
        <Loader2 className="size-3 animate-spin" aria-hidden="true" /> Restoring
      </Badge>
    );
  }
  if (backup.status === 'running') return <Badge variant="secondary">Running</Badge>;
  if (backup.status === 'failed') return <Badge variant="destructive">Failed</Badge>;
  if (backup.verified === false) return <Badge variant="destructive">Restore test failed</Badge>;
  return <Badge variant="success">{backup.verified ? 'Tested' : 'Done'}</Badge>;
}

function Notes({ backup }: { backup: Backup }) {
  const failed = backup.copies.filter((copy) => !copy.ok);
  const copied = backup.copies.filter((copy) => copy.ok).map((copy) => copy.destinationName);
  const problem = backup.restore?.state === 'failed' ? `Restore failed: ${backup.restore.error}` : backup.error;
  return (
    <>
      {problem ? <p className="text-destructive mt-1 max-w-32 text-xs whitespace-normal md:max-w-xs">{problem}</p> : null}
      {failed.map((copy) => (
        <p key={copy.destinationId} className="text-destructive mt-1 max-w-32 text-xs whitespace-normal md:max-w-xs">
          Not copied to {copy.destinationName}: {copy.error}
        </p>
      ))}
      {copied.length ? <p className="text-muted-foreground mt-1 text-xs">Also on {copied.join(', ')}</p> : null}
    </>
  );
}

export function BackupTable({
  backups,
  showName,
  onRestore,
}: {
  backups: Backup[];
  showName?: boolean;
  onRestore: (backup: Backup) => void;
}) {
  const { canManage } = useBackupPermissions();
  const remove = useDeleteBackup();
  const [doomed, setDoomed] = useState<Backup | null>(null);

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Taken</TableHead>
            {showName ? <TableHead className="hidden md:table-cell">Service</TableHead> : null}
            <TableHead>State</TableHead>
            <TableHead className="hidden text-right md:table-cell">Size</TableHead>
            <TableHead className="text-right">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {backups.map((backup) => (
            <TableRow key={backup.id}>
              <TableCell className="align-top">
                <span title={Format.dateTime(backup.startedAt)}>{Format.relativeTime(backup.startedAt)}</span>
                <p className="text-muted-foreground text-xs">{TRIGGER_LABELS[backup.trigger]}</p>
                {/* The columns a phone has no room for. */}
                <p className="text-muted-foreground text-xs tabular-nums md:hidden">
                  {showName ? <span className="block">{backup.serviceName}</span> : null}
                  {backup.status === 'success' ? fileSize(backup.sizeBytes) : null}
                </p>
              </TableCell>
              {showName ? (
                <TableCell className="hidden align-top font-medium md:table-cell">{backup.serviceName}</TableCell>
              ) : null}
              <TableCell className="align-top">
                <State backup={backup} />
                <Notes backup={backup} />
              </TableCell>
              <TableCell className="hidden text-right align-top tabular-nums md:table-cell">
                {backup.status === 'success' ? fileSize(backup.sizeBytes) : ''}
              </TableCell>
              <TableCell className="align-top">
                {canManage ? (
                  <div className="flex justify-end gap-1">
                    {backup.status === 'success' ? (
                      <>
                        <Button asChild variant="ghost" size="icon">
                          <a href={backupsService.downloadUrl(backup.id)} download aria-label={`Download ${backup.fileName}`} title="Download (encrypted)">
                            <Download aria-hidden="true" />
                          </a>
                        </Button>
                        {backup.engine === 'panel' ? null : (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Restore ${backup.serviceName}`}
                            title="Restore"
                            disabled={backup.restore?.state === 'running'}
                            onClick={() => onRestore(backup)}
                          >
                            <RotateCcw aria-hidden="true" />
                          </Button>
                        )}
                      </>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete backup of ${backup.serviceName}`}
                      title="Delete"
                      disabled={backup.status === 'running'}
                      onClick={() => setDoomed(backup)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                ) : null}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog open={Boolean(doomed)} onOpenChange={(open) => (open ? null : setDoomed(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this backup?</DialogTitle>
            <DialogDescription>
              {doomed ? `${doomed.serviceName}, ${Format.dateTime(doomed.startedAt)}.` : ''} The file on the server is
              removed. Copies already sent elsewhere stay.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDoomed(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => doomed && remove.mutate(doomed.id, { onSuccess: () => setDoomed(null) })}
            >
              Delete backup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
