import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { SsoScreen } from '@/features/sso/SsoScreen';
import { useSsoCallback } from '@/hooks/useSso';
import { useAuthStore } from '@/store/authStore';

export function SsoCallbackPage() {
  const { search } = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const setUser = useAuthStore((s) => s.setUser);
  const callback = useSsoCallback(search);

  const result = callback.data;
  useEffect(() => {
    if (!result) return;
    if ('mfaRequired' in result) {
      navigate('/login', { replace: true, state: { mfa: true } });
      return;
    }
    setUser(result.user);
    client.setQueryData(['auth', 'me'], result.user);
    navigate('/', { replace: true });
  }, [result, navigate, client, setUser]);

  return <SsoScreen step="Checking your identity" error={callback.error?.message} />;
}
