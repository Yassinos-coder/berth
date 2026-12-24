import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useRemoveSso, useSaveSso, useSsoSettings } from '@/hooks/useSso';
import type { SsoSettingsData } from '@/services/ssoService';

const list = (value: string) => value.split(',').map((item) => item.trim()).filter(Boolean);

function Field({ id, label, hint, ...input }: { id: string; label: string; hint?: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint ? (
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function SsoForm({ data }: { data: SsoSettingsData }) {
  const { config, endpoints } = data;
  const save = useSaveSso();
  const remove = useRemoveSso();
  const [form, setForm] = useState({
    name: config?.name ?? '',
    issuer: config?.issuer ?? '',
    clientId: config?.clientId ?? '',
    clientSecret: '',
    roleClaim: config?.roleClaim ?? 'roles',
    adminValues: config?.adminValues.join(', ') ?? '',
    deployerValues: config?.deployerValues.join(', ') ?? '',
    viewerValues: config?.viewerValues.join(', ') ?? '',
    allowedDomains: config?.allowedDomains.join(', ') ?? '',
  });
  const [enabled, setEnabled] = useState(config?.enabled ?? true);
  const [autoProvision, setAutoProvision] = useState(config?.autoProvision ?? true);

  const bind = (key: keyof typeof form) => ({
    id: `sso-${key}`,
    value: form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setForm((current) => ({ ...current, [key]: event.target.value })),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({
      name: form.name.trim(),
      issuer: form.issuer.trim(),
      clientId: form.clientId.trim(),
      clientSecret: form.clientSecret || undefined,
      roleClaim: form.roleClaim.trim(),
      adminValues: list(form.adminValues),
      deployerValues: list(form.deployerValues),
      viewerValues: list(form.viewerValues),
      allowedDomains: list(form.allowedDomains),
      enabled,
      autoProvision,
    });
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="bg-muted/50 space-y-2 rounded-lg border p-4 text-sm">
        <p className="font-medium">Give these addresses to your identity provider</p>
        <dl className="space-y-1.5">
          {[
            ['Redirect URI', endpoints.redirectUri],
            ['Sign-in link from its app', endpoints.initiateLoginUri],
            ['Back-channel logout URI', endpoints.backchannelLogoutUri],
          ].map(([term, value]) => (
            <div key={term} className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
              <dt className="text-muted-foreground sm:w-48 sm:shrink-0">{term}</dt>
              <dd className="font-mono text-xs break-all select-all">{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name on the sign-in button" placeholder="Acme" required {...bind('name')} />
        <Field label="Issuer URL" placeholder="https://id.example.com" type="url" required {...bind('issuer')} />
        <Field label="Client ID" required autoComplete="off" {...bind('clientId')} />
        <Field
          label="Client secret"
          type="password"
          autoComplete="new-password"
          required={!config}
          placeholder={config ? 'Unchanged' : ''}
          {...bind('clientSecret')}
        />
        <Field label="Allowed email domains" placeholder="example.com" required hint="Separate with commas." {...bind('allowedDomains')} />
        <Field label="Role claim" required hint="The ID token claim that lists a person's roles or groups." {...bind('roleClaim')} />
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Who gets which role</legend>
        <p className="text-muted-foreground text-xs">
          Claim values that grant each Berth role, separated by commas. Anyone who matches none cannot sign in.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Admin" placeholder="DEVELOPER" {...bind('adminValues')} />
          <Field label="Deployer" {...bind('deployerValues')} />
          <Field label="Viewer" {...bind('viewerValues')} />
        </div>
      </fieldset>

      <div className="space-y-3">
        <label className="flex items-center gap-3 text-sm">
          <Switch checked={enabled} onCheckedChange={setEnabled} />
          Allow sign-in through this provider
        </label>
        <label className="flex items-center gap-3 text-sm">
          <Switch checked={autoProvision} onCheckedChange={setAutoProvision} />
          Create an account the first time someone signs in
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          Save
        </Button>
        {config ? (
          <Button
            type="button"
            variant="outline"
            disabled={remove.isPending}
            onClick={() => window.confirm('Remove single sign-on? People who only sign in this way lose access.') && remove.mutate()}
          >
            Remove
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export function SsoSettings() {
  const settings = useSsoSettings();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Single sign-on</CardTitle>
        <CardDescription>
          Let your team sign in with your own identity provider over OpenID Connect (Google, Microsoft Entra, Okta, Keycloak or your own app).
        </CardDescription>
      </CardHeader>
      <CardContent>
        {settings.data ? (
          // Remounted when the provider is added or removed, so the fields follow what is stored.
          <SsoForm key={settings.data.config?.issuer ?? 'new'} data={settings.data} />
        ) : settings.error ? (
          <p className="text-destructive text-sm">{settings.error.message}</p>
        ) : (
          <Skeleton className="h-64 w-full" />
        )}
      </CardContent>
    </Card>
  );
}
