import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DatabaseBackup, Upload } from 'lucide-react';
import { EmptyState } from '@/components/shared/EmptyState';
import { PageHeader } from '@/components/shared/PageHeader';
import { QueryBoundary } from '@/components/shared/QueryBoundary';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BackupTable } from '@/features/backups/BackupTable';
import { Destinations } from '@/features/backups/Destinations';
import { EncryptionSettings } from '@/features/backups/EncryptionSettings';
import { ImportDialog } from '@/features/backups/ImportDialog';
import { KeySetup } from '@/features/backups/KeySetup';
import { RestoreDialog } from '@/features/backups/RestoreDialog';
import { ScheduleList } from '@/features/backups/ScheduleList';
import { useBackupKey, useBackupPermissions, useBackups, useBackupSubjects } from '@/hooks/useBackups';
import type { Backup } from '@/interfaces/backups';

const TABS = [
  ['schedules', 'Schedules'],
  ['history', 'Backups'],
  ['destinations', 'Destinations'],
  ['encryption', 'Encryption'],
];

export function BackupsPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find(([id]) => id === params.get('tab'))?.[0] ?? 'schedules';
  const key = useBackupKey();
  const subjects = useBackupSubjects();
  const backups = useBackups();
  const { canManage } = useBackupPermissions();
  const [restoring, setRestoring] = useState<Backup | null>(null);
  const [wanted, setWanted] = useState<string | null>(null);
  // An import is restored as soon as its row arrives.
  const imported = wanted ? (backups.data?.find((backup) => backup.id === wanted) ?? null) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Backups"
        description="Encrypted copies of your databases and files, restorable in minutes."
        actions={
          canManage && key.data?.configured ? (
            <ImportDialog
              onRestore={setWanted}
              trigger={
                <Button variant="outline">
                  <Upload aria-hidden="true" /> Import a file
                </Button>
              }
            />
          ) : null
        }
      />

      <QueryBoundary
        isLoading={key.isLoading || subjects.isLoading}
        isError={key.isError || subjects.isError}
        error={key.error ?? subjects.error}
        onRetry={() => {
          void key.refetch();
          void subjects.refetch();
        }}
      >
        {!key.data?.configured ? (
          <KeySetup canManage={canManage} />
        ) : (
          <Tabs
            value={tab}
            onValueChange={(next) => setParams(next === 'schedules' ? {} : { tab: next }, { replace: true })}
          >
            <div className="w-full overflow-x-auto">
              <TabsList className="w-fit">
                {TABS.map(([id, label]) => (
                  <TabsTrigger key={id} value={id} className="flex-none">
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>

            <TabsContent value="schedules" className="mt-4">
              {subjects.data?.length ? (
                <ScheduleList subjects={subjects.data} />
              ) : (
                <EmptyState
                  icon={DatabaseBackup}
                  title="Nothing to back up yet"
                  description="Create a database or a service with a volume and it appears here."
                />
              )}
            </TabsContent>

            <TabsContent value="history" className="mt-4">
              {backups.data?.length ? (
                <Card className="py-0">
                  <CardContent className="p-0">
                    <BackupTable backups={backups.data} showName onRestore={setRestoring} />
                  </CardContent>
                </Card>
              ) : (
                <EmptyState
                  icon={DatabaseBackup}
                  title="No backups yet"
                  description="Take one from the Schedules tab, or import a file."
                />
              )}
            </TabsContent>

            <TabsContent value="destinations" className="mt-4">
              <Destinations />
            </TabsContent>

            <TabsContent value="encryption" className="mt-4">
              <EncryptionSettings />
            </TabsContent>
          </Tabs>
        )}
      </QueryBoundary>

      <RestoreDialog
        backup={restoring ?? imported}
        onClose={() => {
          setRestoring(null);
          setWanted(null);
        }}
      />
    </div>
  );
}
