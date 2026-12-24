import type { DeploymentStatus } from '@/interfaces';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deploymentsService } from '@/services/deploymentsService';
import { queryKeys } from '@/lib/queryClient';
import { notify } from '@/lib/toast';
import { useLiveInterval } from '@/hooks/useLive';

export function useDeployments() {
  const busyInterval = useLiveInterval(3000);
  const idleInterval = useLiveInterval(10_000);
  return useQuery({
    queryKey: queryKeys.deployments,
    queryFn: () => deploymentsService.list(),
    refetchInterval: (query) => (hasInFlight(query.state.data) ? busyInterval : idleInterval),
  });
}

const IN_FLIGHT: DeploymentStatus[] = ['queued', 'building', 'deploying'];

function hasInFlight(deployments?: { status: DeploymentStatus }[]) {
  return deployments?.some((deployment) => IN_FLIGHT.includes(deployment.status)) ?? false;
}

export function useServiceDeployments(serviceId: string) {
  const busyInterval = useLiveInterval(3000);
  const idleInterval = useLiveInterval(10_000);
  return useQuery({
    queryKey: queryKeys.serviceDeployments(serviceId),
    queryFn: () => deploymentsService.listForService(serviceId),
    enabled: Boolean(serviceId),
    refetchInterval: (query) => (hasInFlight(query.state.data) ? busyInterval : idleInterval),
  });
}

export function useRollback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (deploymentId: string) =>
      deploymentsService.rollback(deploymentId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.deployments });
      notify.success('Rollback started');
    },
    onError: (error) =>
      notify.error('Rollback failed', { description: error.message }),
  });
}
