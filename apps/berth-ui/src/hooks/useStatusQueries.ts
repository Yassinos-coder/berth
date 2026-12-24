import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useLiveInterval } from '@/hooks/useLive';
import { incidentsService, statusPagesService } from '@/services/statusService';
import { notify } from '@/lib/toast';
import type { IncidentInput, IncidentStatus, StatusPageInput } from '@/interfaces/status';

const PAGES = ['statusPages'];
const INCIDENTS = ['incidents'];

export function useStatusPages() {
  return useQuery({ queryKey: PAGES, queryFn: () => statusPagesService.list(), refetchInterval: useLiveInterval(30_000) });
}

export function useIncidents() {
  return useQuery({ queryKey: INCIDENTS, queryFn: () => incidentsService.list(), refetchInterval: useLiveInterval(15_000) });
}

export function useStatusDnsCheck(domain: string) {
  const debounced = useDebouncedValue(domain.trim().toLowerCase(), 600);
  return useQuery({
    queryKey: ['statusPages', 'dns', debounced],
    queryFn: () => statusPagesService.dnsCheck(debounced),
    enabled: /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(debounced),
    retry: false,
  });
}

function useStatusMutation<V, R>(mutationFn: (variables: V) => Promise<R>, keys: QueryKey[], done: string, failed: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      notify.success(done);
      for (const queryKey of keys) void client.invalidateQueries({ queryKey });
    },
    onError: (error) => notify.error(failed, { description: error.message }),
  });
}

export function useSaveStatusPage() {
  return useStatusMutation(
    ({ id, input }: { id?: string; input: StatusPageInput }) =>
      id ? statusPagesService.update(id, input) : statusPagesService.create(input),
    [PAGES, INCIDENTS],
    'Status page saved',
    'Could not save the status page',
  );
}

export function useDeleteStatusPage() {
  return useStatusMutation((id: string) => statusPagesService.remove(id), [PAGES, INCIDENTS], 'Status page deleted', 'Could not delete the status page');
}

export function useReportIncident() {
  return useStatusMutation((input: IncidentInput) => incidentsService.create(input), [INCIDENTS], 'Incident published', 'Could not publish the incident');
}

export function usePostIncidentUpdate() {
  return useStatusMutation(
    ({ id, status, message }: { id: string; status: IncidentStatus; message: string }) => incidentsService.addUpdate(id, status, message),
    [INCIDENTS],
    'Update published',
    'Could not publish the update',
  );
}

export function useDeleteIncident() {
  return useStatusMutation((id: string) => incidentsService.remove(id), [INCIDENTS], 'Incident deleted', 'Could not delete the incident');
}
