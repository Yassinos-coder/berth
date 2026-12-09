import { useState } from 'react';
import { Loader2, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SCOPE_OPTIONS } from '@/features/auth/tokenScopes';
import type { ApiTokenScope } from '@/interfaces';

const EXPIRY_OPTIONS = [
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '365', label: '1 year' },
];

export interface ConsentCardProps {
  clientName: string;
  /** Shown when the approval sends the browser to another site. */
  destination?: string;
  requestedScope: ApiTokenScope;
  /** OAuth tokens expire on their own and refresh, so no lifetime choice there. */
  showExpiry?: boolean;
  pending: boolean;
  error?: string;
  onApprove: (scope: ApiTokenScope, expiresInDays: number) => void;
  onDeny: () => void;
}

export function ConsentCard({
  clientName,
  destination,
  requestedScope,
  showExpiry = true,
  pending,
  error,
  onApprove,
  onDeny,
}: ConsentCardProps) {
  const [scope, setScope] = useState<ApiTokenScope>(requestedScope);
  const [expiry, setExpiry] = useState('90');
  const hint = SCOPE_OPTIONS.find((option) => option.value === scope)?.hint;

  return (
    <div className="space-y-5">
      <div className="bg-muted rounded-lg border p-3 text-sm">
        <p className="font-medium">{clientName}</p>
        {destination ? (
          <p className="text-muted-foreground mt-0.5 text-xs">
            Returns to <span className="text-foreground font-mono">{destination}</span>
          </p>
        ) : null}
        <p className="text-muted-foreground mt-1">
          wants to act on this panel as you. Only approve a request you started yourself.
        </p>
      </div>

      <div className="space-y-2">
        <Label>Access</Label>
        <Select value={scope} onValueChange={(value) => setScope(value as ApiTokenScope)}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SCOPE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-muted-foreground text-xs">{hint}</p>
        {scope === 'full' ? (
          <p className="text-destructive flex items-center gap-1.5 text-xs">
            <ShieldAlert className="size-3.5" aria-hidden="true" /> Full access can change anything your role can.
          </p>
        ) : null}
      </div>

      {showExpiry ? (
        <div className="space-y-2">
          <Label>Expires</Label>
          <Select value={expiry} onValueChange={setExpiry}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EXPIRY_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}

      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" disabled={pending} onClick={onDeny}>
          Deny
        </Button>
        <Button className="flex-1" disabled={pending} onClick={() => onApprove(scope, Number(expiry))}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          Approve
        </Button>
      </div>
    </div>
  );
}
