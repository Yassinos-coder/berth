import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  backupDestinationsService,
  backupKeyService,
  backupPoliciesService,
  backupsService,
} from '@/services/backupsService';
import { notify } from '@/lib/toast';
import { useLiveInterval } from '@/hooks/useLive';
import { useAuth } from '@/hooks/useAuth';
import type { BackupDestinationInput, BackupPolicy } from '@/interfaces/backups';

/** What the signed-in person may do with backups. */
export function useBackupPermissions() {
  const role = useAuth().user?.role;
  const canManage = role === 'owner' || role === 'admin';
  return { canManage, canRun: canManage || role === 'deployer' };
}

export function useBackups(subject?: string) {
  const refetchInterval = useLiveInterval(5000);
  return useQuery({
    queryKey: ['backups', 'list', subject ?? 'all'],
    queryFn: () => backupsService.list(subject),
    // A restore reports through this list and announces nothing else while it runs.
    refetchInterval: (query) =>
      query.state.data?.some((backup) => backup.restore?.state === 'running') ? 3000 : refetchInterval,
  });
}

export function useBackupSubjects() {
  const refetchInterval = useLiveInterval(10_000);
  return useQuery({ queryKey: ['backups', 'subjects'], queryFn: () => backupsService.subjects(), refetchInterval });
}

export function useBackupKey() {
  return useQuery({ queryKey: ['backups', 'key'], queryFn: () => backupKeyService.info() });
}

export function useBackupDestinations() {
  return useQuery({ queryKey: ['backups', 'destinations'], queryFn: () => backupDestinationsService.list() });
}

function useBackupMutation<TInput, TResult>(
  mutationFn: (input: TInput) => Promise<TResult>,
  messages: { success?: string; failure: string },
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      if (messages.success) notify.success(messages.success);
    },
    onError: (error: Error) => notify.error(messages.failure, { description: error.message }),
    onSettled: () => client.invalidateQueries({ queryKey: ['backups'] }),
  });
}

export const useRunBackup = () =>
  useBackupMutation((subject: string) => backupsService.run(subject), {
    success: 'Backup started',
    failure: 'Could not start the backup',
  });

export const useDeleteBackup = () =>
  useBackupMutation((id: string) => backupsService.remove(id), {
    success: 'Backup deleted',
    failure: 'Could not delete the backup',
  });

export const useRestoreBackup = () =>
  useBackupMutation(
    ({ id, ...body }: { id: string; password: string; targetServiceId?: string; pointInTime?: string }) =>
      backupsService.restore(id, body),
    { success: 'Restore started', failure: 'Could not restore' },
  );

export const useImportBackup = () =>
  useBackupMutation(({ subject, file }: { subject: string; file: File }) => backupsService.import(subject, file), {
    failure: 'Could not import the file',
  });

export const useSetupBackupKey = () =>
  useBackupMutation((password: string) => backupKeyService.setup(password), {
    success: 'Backup password set',
    failure: 'Could not set the password',
  });

export const useChangeBackupPassword = () =>
  useBackupMutation(
    ({ current, next }: { current: string; next: string }) => backupKeyService.changePassword(current, next),
    { success: 'Backup password changed', failure: 'Could not change the password' },
  );

export const useSaveBackupPolicy = () =>
  useBackupMutation(
    ({ subject, policy }: { subject: string; policy: BackupPolicy }) => backupPoliciesService.save(subject, policy),
    { success: 'Schedule saved', failure: 'Could not save the schedule' },
  );

export const useRemoveBackupPolicy = () =>
  useBackupMutation((subject: string) => backupPoliciesService.remove(subject), {
    success: 'Schedule removed',
    failure: 'Could not remove the schedule',
  });

export const useCreateDestination = () =>
  useBackupMutation((input: BackupDestinationInput) => backupDestinationsService.create(input), {
    success: 'Destination added',
    failure: 'Could not add the destination',
  });

export const useTestDestination = () =>
  useBackupMutation((id: string) => backupDestinationsService.test(id), { failure: 'Could not test the destination' });

export const useForgetDestinationHost = () =>
  useBackupMutation((id: string) => backupDestinationsService.forgetHost(id), {
    failure: 'Could not reset the server identity',
  });

export const useRemoveDestination = () =>
  useBackupMutation((id: string) => backupDestinationsService.remove(id), {
    success: 'Destination removed',
    failure: 'Could not remove the destination',
  });
