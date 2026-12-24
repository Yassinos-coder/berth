import { useEffect } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { SsoScreen } from '@/features/sso/SsoScreen';
import { useSession } from '@/hooks/useAuth';
import { useSsoStart } from '@/hooks/useSso';

/** Where an identity provider's app links to: `/sso/start?iss=…` begins the sign-in by itself. */
export function SsoStartPage() {
  const [params] = useSearchParams();
  const session = useSession();
  const start = useSsoStart(params.get('iss') ?? undefined, session.isError);

  const url = start.data?.url;
  useEffect(() => {
    if (url) window.location.replace(url);
  }, [url]);

  if (session.data) return <Navigate to="/" replace />;
  return <SsoScreen step="Contacting your identity provider" error={start.error?.message} />;
}
