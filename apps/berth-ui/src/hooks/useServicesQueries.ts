import { useQuery } from '@tanstack/react-query';
import { servicesService } from '@/services/servicesService';
import { queryKeys } from '@/lib/queryClient';
import { useLiveInterval, useWatchService } from '@/hooks/useLive';

export function useServices() {
  const refetchInterval = useLiveInterval(5000);
  return useQuery({
    queryKey: queryKeys.services,
    queryFn: () => servicesService.list(),
    refetchInterval,
  });
}

export function useService(id: string) {
  const refetchInterval = useLiveInterval(5000);
  return useQuery({
    queryKey: queryKeys.service(id),
    queryFn: () => servicesService.getById(id),
    enabled: Boolean(id),
    refetchInterval,
  });
}

export function useServiceLogs(id: string) {
  useWatchService(id);
  const refetchInterval = useLiveInterval(2500);
  return useQuery({
    queryKey: queryKeys.serviceLogs(id),
    queryFn: () => servicesService.logs(id),
    enabled: Boolean(id),
    refetchInterval,
  });
}

export function useServiceMetricsHistory(id: string, range: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.serviceMetricsHistory(id, range),
    queryFn: () => servicesService.metricsHistory(id, range),
    enabled: Boolean(id) && enabled,
    refetchInterval: 60_000,
  });
}

export function useServiceMetrics(id: string) {
  useWatchService(id);
  const refetchInterval = useLiveInterval(4000);
  return useQuery({
    queryKey: queryKeys.serviceMetrics(id),
    queryFn: () => servicesService.metrics(id),
    enabled: Boolean(id),
    refetchInterval,
  });
}

export function useServiceTraffic(id: string, range: string) {
  return useQuery({
    queryKey: queryKeys.serviceTraffic(id, range),
    queryFn: () => servicesService.traffic(id, range),
    enabled: Boolean(id),
    refetchInterval: 60_000,
  });
}

export function useServiceMetricsPeak(id: string) {
  return useQuery({
    queryKey: [...queryKeys.serviceMetrics(id), 'peak'],
    queryFn: () => servicesService.metricsPeak(id),
    enabled: Boolean(id),
    refetchInterval: 60_000,
  });
}

export function useServiceConnection(id: string, enabled = true) {
  return useQuery({
    queryKey: [...queryKeys.service(id), 'connection'],
    queryFn: () => servicesService.connection(id),
    enabled: Boolean(id) && enabled,
  });
}

export function useServiceEnv(id: string) {
  return useQuery({
    queryKey: [...queryKeys.service(id), 'env'],
    queryFn: () => servicesService.getEnv(id),
    enabled: Boolean(id),
  });
}
