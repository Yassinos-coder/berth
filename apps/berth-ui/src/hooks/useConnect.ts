import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { connectService } from '@/services/connectService';
import { oauthService, type AuthorizeParams } from '@/services/oauthService';
import { notify } from '@/lib/toast';
import type { ApiTokenScope } from '@/interfaces';

const GRANTS_KEY = ['oauth', 'grants'];

export function useConnectRequest(code: string) {
  return useQuery({
    queryKey: ['connect', code],
    queryFn: () => connectService.describe(code),
    retry: false,
  });
}

export function useConnectDecision(code: string) {
  const approve = useMutation({
    mutationFn: (input: { scope: ApiTokenScope; expiresInDays: number }) =>
      connectService.approve({ code, scope: input.scope, expiresInDays: input.expiresInDays }),
  });
  const deny = useMutation({ mutationFn: () => connectService.deny(code) });
  return { approve, deny };
}

export function useAuthorizeRequest(params: AuthorizeParams) {
  return useQuery({
    queryKey: ['oauth', 'authorize', params],
    queryFn: () => oauthService.info(params),
    retry: false,
  });
}

/** Both decisions end with the browser leaving for the client's redirect URI. */
export function useAuthorizeDecision(params: AuthorizeParams) {
  const leave = ({ redirectTo }: { redirectTo: string }) => window.location.assign(redirectTo);
  const approve = useMutation({
    mutationFn: (scope: ApiTokenScope) => oauthService.approve(params, scope),
    onSuccess: leave,
  });
  const deny = useMutation({ mutationFn: () => oauthService.deny(params), onSuccess: leave });
  return { approve, deny };
}

export function useOAuthGrants() {
  return useQuery({ queryKey: GRANTS_KEY, queryFn: () => oauthService.grants() });
}

export function useRevokeOAuthGrant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => oauthService.revokeGrant(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: GRANTS_KEY });
      notify.success('Access revoked');
    },
    onError: (error) => notify.error('Could not revoke access', { description: error.message }),
  });
}
