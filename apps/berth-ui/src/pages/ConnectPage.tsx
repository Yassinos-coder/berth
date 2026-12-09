import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { ConsentCard } from '@/features/auth/components/ConsentCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useConnectDecision, useConnectRequest } from '@/hooks/useConnect';

type Outcome = 'approved' | 'denied' | null;

function CodeEntry({ onSubmit }: { onSubmit: (code: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <AuthLayout title="Connect a client" subtitle="Enter the code shown in your terminal or app">
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="connect-code">Code</Label>
          <Input
            id="connect-code"
            autoFocus
            placeholder="ABCD-EFGH"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && value.trim() && onSubmit(value.trim())}
          />
        </div>
        <Button className="w-full" disabled={!value.trim()} onClick={() => onSubmit(value.trim())}>
          Continue
        </Button>
      </div>
    </AuthLayout>
  );
}

function Review({ code, onReset }: { code: string; onReset: () => void }) {
  const request = useConnectRequest(code);
  const { approve, deny } = useConnectDecision(code);
  const [outcome, setOutcome] = useState<Outcome>(null);

  if (request.isLoading) {
    return (
      <AuthLayout title="Connect a client" subtitle="Checking the code">
        <Loader2 className="text-muted-foreground mx-auto size-6 animate-spin" aria-hidden="true" />
      </AuthLayout>
    );
  }

  if (request.isError || !request.data) {
    return (
      <AuthLayout title="Code not valid" subtitle="It may have expired or already been used">
        <Button className="w-full" variant="outline" onClick={onReset}>
          Enter a different code
        </Button>
      </AuthLayout>
    );
  }

  if (outcome) {
    const approved = outcome === 'approved';
    return (
      <AuthLayout
        title={approved ? 'Connected' : 'Request denied'}
        subtitle={approved ? 'You can close this tab and go back to your terminal.' : 'Nothing was shared.'}
      >
        {approved ? (
          <CheckCircle2 className="text-primary mx-auto size-10" aria-hidden="true" />
        ) : (
          <XCircle className="text-muted-foreground mx-auto size-10" aria-hidden="true" />
        )}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Authorize access" subtitle="Review what this client is asking for" wide>
      <ConsentCard
        clientName={request.data.clientName}
        requestedScope={request.data.requestedScope}
        pending={approve.isPending || deny.isPending}
        error={approve.error?.message}
        onApprove={(scope, expiresInDays) =>
          approve.mutate({ scope, expiresInDays }, { onSuccess: () => setOutcome('approved') })
        }
        onDeny={() => deny.mutate(undefined, { onSuccess: () => setOutcome('denied') })}
      />
    </AuthLayout>
  );
}

export function ConnectPage() {
  const [params, setParams] = useSearchParams();
  const code = params.get('code')?.trim() ?? '';
  const choose = (value: string) => setParams(value ? { code: value } : {}, { replace: true });

  if (!code) return <CodeEntry onSubmit={choose} />;
  return <Review code={code} onReset={() => choose('')} />;
}
