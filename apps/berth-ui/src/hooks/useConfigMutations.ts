import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  configService,
  serviceConfigService,
  type CreateConfigStackPayload,
  type SyncConfigStackPayload,
} from '@/services/configService';
import { queryKeys } from '@/lib/queryClient';
import { notify } from '@/lib/toast';

export function usePreviewConfig() {
  return useMutation({
    mutationFn: (document: string) => configService.preview(document),
    onError: (error) => notify.error('Could not read berth.json', { description: error.message }),
  });
}

export function useCreateConfigStack() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateConfigStackPayload) => configService.createStack(payload),
    onSuccess: (stack) => {
      qc.invalidateQueries({ queryKey: queryKeys.services });
      notify.success(
        stack.services.length === 1 ? `${stack.services[0].name} created from ${stack.path}` : `${stack.services.length} services created from ${stack.path}`,
        { description: 'Reconciling desired state on the agent.' },
      );
    },
    onError: (error) => notify.error('Could not deploy berth.json', { description: error.message }),
  });
}

export function useSyncConfigStack(serviceId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ stackId, payload }: { stackId: string; payload?: SyncConfigStackPayload }) =>
      configService.syncStack(stackId, payload),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: queryKeys.services });
      if (serviceId) qc.invalidateQueries({ queryKey: queryKeys.serviceConfig(serviceId) });
      if (result.failed.length > 0) {
        notify.error(`${result.stack.path} could not be applied`, { description: result.failed[0].message });
        return;
      }
      notify.success(`${result.stack.path} applied`, {
        description: result.created.length > 0 ? `${result.created.length} new service(s) created.` : undefined,
      });
    },
    onError: (error) => notify.error('Sync failed', { description: error.message }),
  });
}

export function useRevertConfig(serviceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (paths?: string[]) => serviceConfigService.revert(serviceId, paths),
    onSuccess: (status) => {
      qc.setQueryData(queryKeys.serviceConfig(serviceId), status);
      qc.invalidateQueries({ queryKey: queryKeys.service(serviceId) });
      notify.success('Reverted to berth.json');
    },
    onError: (error) => notify.error('Could not revert', { description: error.message }),
  });
}

export function useLinkConfig(serviceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (path?: string) => serviceConfigService.link(serviceId, path),
    onSuccess: (status) => {
      qc.setQueryData(queryKeys.serviceConfig(serviceId), status);
      qc.invalidateQueries({ queryKey: queryKeys.service(serviceId) });
      notify.success(`Following ${status.stack?.path ?? 'berth.json'}`);
    },
    onError: (error) => notify.error('Could not link berth.json', { description: error.message }),
  });
}

export function useUnlinkConfig(serviceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => serviceConfigService.unlink(serviceId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.serviceConfig(serviceId) });
      qc.invalidateQueries({ queryKey: queryKeys.service(serviceId) });
      notify.info('No longer following berth.json', { description: 'The service keeps its current settings.' });
    },
    onError: (error) => notify.error('Could not unlink', { description: error.message }),
  });
}

/** Fetches the berth.json text that matches the service as it runs now. */
export function useExportConfig(serviceId: string) {
  return useMutation({
    mutationFn: () => serviceConfigService.export(serviceId),
    onError: (error) => notify.error('Could not export berth.json', { description: error.message }),
  });
}
