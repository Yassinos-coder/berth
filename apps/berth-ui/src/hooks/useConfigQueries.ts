import { useQuery } from '@tanstack/react-query';
import { configService, serviceConfigService } from '@/services/configService';
import { queryKeys } from '@/lib/queryClient';

/** Looks for a berth.json at the branch head, in the root directory first. */
export function useConfigDetection(repo: string, branch: string, rootDirectory: string) {
  return useQuery({
    queryKey: queryKeys.configDetection(repo, branch, rootDirectory),
    queryFn: () => configService.detect(repo, branch, rootDirectory || undefined),
    enabled: Boolean(repo && branch),
    staleTime: 30_000,
    retry: false,
  });
}

export function useServiceConfig(serviceId: string) {
  return useQuery({
    queryKey: queryKeys.serviceConfig(serviceId),
    queryFn: () => serviceConfigService.status(serviceId),
    enabled: Boolean(serviceId),
  });
}

export function useConfigStack(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.configStack(id ?? ''),
    queryFn: () => configService.stack(id!),
    enabled: Boolean(id),
  });
}
