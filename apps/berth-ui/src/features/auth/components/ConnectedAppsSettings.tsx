import { Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SCOPE_OPTIONS } from '@/features/auth/tokenScopes';
import { Format } from '@/lib/format';
import type { OAuthGrant } from '@/services/oauthService';

export function ConnectedAppsSettings({
  grants,
  revoking,
  onRevoke,
}: {
  grants: OAuthGrant[];
  revoking: boolean;
  onRevoke: (id: string) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Connected apps</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-muted-foreground text-sm">
          Apps you approved through a connect link. Revoking one signs it out immediately.
        </p>
        {grants.length === 0 ? (
          <p className="text-muted-foreground text-sm">No connected apps yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>App</TableHead>
                <TableHead>Access</TableHead>
                <TableHead>Connected</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {grants.map((grant) => (
                <TableRow key={grant.id}>
                  <TableCell className="font-medium">{grant.clientName}</TableCell>
                  <TableCell>
                    <Badge variant={grant.scope === 'full' ? 'destructive' : 'secondary'}>
                      {SCOPE_OPTIONS.find((option) => option.value === grant.scope)?.label}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">{Format.relativeTime(grant.createdAt)}</TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Revoke ${grant.clientName}`}
                      disabled={revoking}
                      onClick={() => onRevoke(grant.id)}
                    >
                      <Trash2 className="text-destructive size-4" aria-hidden="true" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
