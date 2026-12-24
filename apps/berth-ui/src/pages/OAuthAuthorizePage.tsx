import { useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { ConsentCard } from '@/features/auth/components/ConsentCard';
import { useAuthorizeDecision, useAuthorizeRequest } from '@/hooks/useConnect';
import { useBrandName } from '@/hooks/useBranding';

export function OAuthAuthorizePage() {
  const brandName = useBrandName();
  const [search] = useSearchParams();
  const params = Object.fromEntries(search.entries());
  const request = useAuthorizeRequest(params);
  const { approve, deny } = useAuthorizeDecision(params);

  if (request.isLoading) {
    return (
      <AuthLayout title="Authorize access" subtitle="Checking the request">
        <Loader2 className="text-muted-foreground mx-auto size-6 animate-spin" aria-hidden="true" />
      </AuthLayout>
    );
  }

  if (request.isError || !request.data) {
    return (
      <AuthLayout title="Request not valid" subtitle={request.error?.message ?? 'This authorization link cannot be used'}>
        <p className="text-muted-foreground text-center text-sm">Start the connection again from your app.</p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Authorize access" subtitle={`An app wants to connect to ${brandName}`} wide>
      <ConsentCard
        clientName={request.data.clientName}
        destination={request.data.redirectHost}
        requestedScope={request.data.requestedScope}
        showExpiry={false}
        pending={approve.isPending || deny.isPending}
        error={approve.error?.message ?? deny.error?.message}
        onApprove={(scope) => approve.mutate(scope)}
        onDeny={() => deny.mutate()}
      />
    </AuthLayout>
  );
}
