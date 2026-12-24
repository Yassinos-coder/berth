import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ssoService, type SsoConfig } from '@/services/ssoService';
import { notify } from '@/lib/toast';

const settingsKey = ['sso', 'settings'];

export function useSsoInfo(enabled = true) {
  return useQuery({ queryKey: ['sso', 'info'], queryFn: () => ssoService.publicInfo(), enabled, retry: false });
}

export function useSsoSettings() {
  return useQuery({ queryKey: settingsKey, queryFn: () => ssoService.settings() });
}

/** A query, so a remount cannot start a second transaction over the first one's cookie. */
export function useSsoStart(issuer: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['sso', 'start', issuer ?? ''],
    queryFn: () => ssoService.start(issuer),
    enabled,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
}

/** A query for the same reason: an authorization code can be redeemed only once. */
export function useSsoCallback(query: string) {
  return useQuery({
    queryKey: ['sso', 'callback', query],
    queryFn: () => ssoService.callback(query),
    retry: false,
    staleTime: Infinity,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });
}

export function useSaveSso() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (config: SsoConfig & { clientSecret?: string }) => ssoService.save(config),
    onSuccess: (data) => {
      client.setQueryData(settingsKey, data);
      void client.invalidateQueries({ queryKey: ['sso', 'info'] });
      notify.success('Single sign-on saved');
    },
    onError: (error) => notify.error('Could not save single sign-on', { description: error.message }),
  });
}

export function useRemoveSso() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => ssoService.remove(),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['sso'] });
      notify.success('Single sign-on removed');
    },
    onError: (error) => notify.error('Could not remove single sign-on', { description: error.message }),
  });
}
