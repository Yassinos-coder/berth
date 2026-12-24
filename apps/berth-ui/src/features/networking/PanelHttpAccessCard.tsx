import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { PanelHttpSettings } from '@/interfaces';

interface Props {
  settings?: PanelHttpSettings;
  canManage: boolean;
  pending: boolean;
  error: boolean;
  onChange: (enabled: boolean) => void;
}

export function PanelHttpAccessCard({ settings, canManage, pending, error, onChange }: Props) {
  return (
    <Card>
      <CardHeader><CardTitle role="heading" aria-level={3} className="text-base">Panel access</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="panel-http-access">HTTP discoverability</Label>
          <Switch id="panel-http-access" checked={settings?.enabled ?? true}
            disabled={!canManage || !settings || pending || (settings.enabled && !settings.domain)}
            onCheckedChange={onChange} />
        </div>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Turn off direct HTTP access to the panel, including its login page and API.
          Berth verifies your HTTPS domain first. HTTP requests to the domain will still redirect to HTTPS.
        </p>
        {settings?.domain ? (
          <p className="text-sm"><a className="text-primary underline underline-offset-4" href={`https://${settings.domain}/settings/networking`}>Open secure panel</a></p>
        ) : <p className="text-sm text-muted-foreground">Configure a panel domain above before disabling HTTP access.</p>}
        {error ? <p role="alert" className="text-sm text-destructive">Could not load HTTP access settings. Try refreshing the page.</p> : null}
        {!canManage ? <p className="text-xs text-muted-foreground">Only organization owners and admins can change this setting.</p> : null}
      </CardContent>
    </Card>
  );
}
