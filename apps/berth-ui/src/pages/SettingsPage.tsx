import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Gauge, Globe2, Moon, Sun } from 'lucide-react';
import { GithubIcon } from '@/components/shared/GithubIcon';
import { PageHeader } from '@/components/shared/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AlertSettingsCard } from '@/features/alerts/AlertSettingsCard';
import { BrowserNotificationsCard } from '@/features/browser-notifications/BrowserNotificationsCard';
import { AdvisorSettingsCard } from '@/features/advisor/AdvisorSettingsCard';
import { PanelHttpAccessCard } from '@/features/networking/PanelHttpAccessCard';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { BrandingSettings } from '@/features/branding/BrandingSettings';
import { SETTINGS_SECTIONS } from '@/layout/nav';
import { useBrandName } from '@/hooks/useBranding';
import { useThemeStore } from '@/store/themeStore';
import { useAuth } from '@/hooks/useAuth';
import { SsoSettings } from '@/features/sso/SsoSettings';
import { TwoFactorSettings } from '@/features/auth/TwoFactorSettings';
import { ApiTokensSettings } from '@/features/auth/ApiTokensSettings';
import { ConnectedAppsSettings } from '@/features/auth/components/ConnectedAppsSettings';
import { McpConnectCard } from '@/features/auth/components/McpConnectCard';
import { useOAuthGrants, useRevokeOAuthGrant } from '@/hooks/useConnect';
import { SessionsSettings } from '@/features/auth/SessionsSettings';
import { RegistryCredentialsSettings } from '@/features/auth/RegistryCredentialsSettings';
import { BackupTargetsSettings } from '@/features/backups/BackupTargetsSettings';
import { NotificationChannelsSettings } from '@/features/notifications/NotificationChannelsSettings';
import { EnvironmentsSettings } from '@/features/environments/EnvironmentsSettings';
import { SourceIntegrationsSettings } from '@/features/integrations/SourceIntegrationsSettings';
import { AuditLog } from '@/features/audit/AuditLog';
import { StatusPagesSettings } from '@/features/status/StatusPagesSettings';
import { githubService } from '@/services/githubService';
import { useGithubStatus } from '@/hooks/useGithubQueries';
import {
  useResourceSettings,
  usePanelDomain,
  usePanelHttpSettings,
  useUpdatePanelHttpSettings,
  useUpdatePanelDomain,
  useUpdateResourceSettings,
  useVersion,
} from '@/hooks/useSystemQueries';
import { notify } from '@/lib/toast';
import { cn } from '@/lib/utils';

export function SettingsPage() {
  const { theme, setTheme } = useThemeStore();
  const { user } = useAuth();
  const brandName = useBrandName();
  const { section } = useParams();
  // GitHub sends people back to /settings with a flag: that belongs on Integrations.
  const fallback = new URLSearchParams(window.location.search).has('github') ? 'integrations' : 'general';
  const current = SETTINGS_SECTIONS.find((item) => item.id === (section ?? fallback)) ?? SETTINGS_SECTIONS[0];
  const queryClient = useQueryClient();
  const [org, setOrg] = useState('My Organization');
  const github = useGithubStatus();
  const version = useVersion();
  const resourceSettings = useResourceSettings();
  const updateResourceSettings = useUpdateResourceSettings();
  const panelDomain = usePanelDomain();
  const panelHttp = usePanelHttpSettings();
  const oauthGrants = useOAuthGrants();
  const revokeGrant = useRevokeOAuthGrant();
  const updatePanelHttp = useUpdatePanelHttpSettings();
  const updatePanelDomain = useUpdatePanelDomain();
  const [domain, setDomain] = useState('');
  const canManageResources = user?.role === 'owner' || user?.role === 'admin';

  useEffect(() => {
    if (panelDomain.data) setDomain(panelDomain.data.domain);
  }, [panelDomain.data]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get('github');
    if (!result) return;
    if (result === 'created') {
      notify.success('GitHub App created — now install it on your repositories');
    } else if (result === 'connected') {
      notify.success('GitHub connected');
    }
    queryClient.invalidateQueries({ queryKey: ['github'] });
    params.delete('github');
    const query = params.toString();
    window.history.replaceState(
      {},
      '',
      window.location.pathname + (query ? `?${query}` : ''),
    );
  }, [queryClient]);

  const createApp = async () => {
    try {
      const { url, manifest } = await githubService.manifest();
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = url;
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = 'manifest';
      input.value = JSON.stringify(manifest);
      form.appendChild(input);
      document.body.appendChild(form);
      form.submit();
    } catch (e) {
      notify.error('Could not start GitHub App creation', {
        description: (e as Error).message,
      });
    }
  };

  const installApp = async () => {
    try {
      const { url } = await githubService.install();
      window.location.href = url;
    } catch (e) {
      notify.error('Could not start GitHub connection', {
        description: (e as Error).message,
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={current.label} description={current.description} />

        {current.id === 'general' ? (<div className="mt-4 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Organization</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="org">Organization name</Label>
                <Input
                  id="org"
                  value={org}
                  onChange={(e) => setOrg(e.target.value)}
                  className="max-w-sm"
                />
              </div>
              <Button size="sm" onClick={() => notify.success('Settings saved')}>
                Save changes
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">About {brandName}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground text-sm">
                  Running version
                </span>
                <Badge variant="secondary">
                  v{version.data?.version ?? '—'}
                </Badge>
                {version.data?.commit ? (
                  <code className="text-muted-foreground text-xs">
                    {version.data.commit}
                  </code>
                ) : null}
              </div>
              {version.data?.updateAvailable ? (
                <p className="text-warning text-sm">
                  An update is available — run{' '}
                  <code className="font-mono">sudo berth-update</code> on the
                  server.
                </p>
              ) : (
                <p className="text-muted-foreground text-sm">
                  You are on the latest <span className="font-mono">production</span> build.
                </p>
              )}
            </CardContent>
          </Card>
          <EnvironmentsSettings />
        </div>) : null}

        {current.id === 'audit' ? (<div className="mt-4">
          <AuditLog />
        </div>) : null}

        {current.id === 'integrations' ? (<div className="mt-4">
          <div className="space-y-4"><Card>
            <CardHeader>
              <CardTitle className="text-base">GitHub</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="bg-foreground text-background flex size-10 items-center justify-center rounded-lg">
                  <GithubIcon className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-medium">GitHub App</p>
                  <p className="text-muted-foreground text-sm">
                    {github.data?.connected
                      ? `Connected as ${github.data.accountLogin}`
                      : github.data?.configured
                        ? 'App ready — install it on your repositories.'
                        : 'Create a GitHub App in one click to deploy from your repositories.'}
                  </p>
                </div>
              </div>
              {github.data?.connected ? (
                <Button variant="outline" onClick={installApp}>
                  Manage
                </Button>
              ) : github.data?.configured ? (
                <Button onClick={installApp}>Install</Button>
              ) : (
                <Button onClick={createApp}>Create GitHub App</Button>
              )}
            </CardContent>
          </Card><SourceIntegrationsSettings /><RegistryCredentialsSettings /></div>
        </div>) : null}

        {current.id === 'resources' ? (<div className="mt-4 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Gauge className="size-4" aria-hidden="true" />
                Smart resources
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-start justify-between gap-6">
                <div className="space-y-1">
                  <Label htmlFor="smart-resources">Automatic memory scaling</Label>
                  <p className="max-w-2xl text-sm text-muted-foreground">
                    Watch running services and add 100 MB when memory stays above
                    90% of its limit. Scaling waits for sustained pressure, uses
                    a five-minute cooldown, and preserves 256 MB for the host.
                  </p>
                </div>
                <Switch
                  id="smart-resources"
                  checked={resourceSettings.data?.enabled ?? false}
                  disabled={
                    resourceSettings.isLoading
                    || updateResourceSettings.isPending
                    || !canManageResources
                  }
                  onCheckedChange={(enabled) =>
                    updateResourceSettings.mutate(enabled)
                  }
                  aria-label="Enable smart resources"
                />
              </div>
              {!canManageResources ? (
                <p className="text-xs text-muted-foreground">
                  Only organization owners and admins can change this setting.
                </p>
              ) : null}
            </CardContent>
          </Card>
          <AlertSettingsCard canManage={canManageResources} />
          <AdvisorSettingsCard canManage={canManageResources} />
        </div>) : null}

        {current.id === 'networking' ? (<div className="mt-4 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Globe2 className="size-4" aria-hidden="true" />
                Panel domain
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="panel-domain">Domain</Label>
                <Input
                  id="panel-domain"
                  value={domain}
                  onChange={(event) => setDomain(event.target.value)}
                  placeholder="berth.example.com"
                  className="max-w-md font-mono"
                  disabled={!canManageResources || panelDomain.isLoading}
                />
                <p className="max-w-2xl text-sm text-muted-foreground">
                  Point this domain&rsquo;s A record to the panel server. Berth
                  will route both the frontend and <code>/api</code> backend,
                  request a TLS certificate, and redirect HTTP to HTTPS.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  disabled={!canManageResources || updatePanelDomain.isPending}
                  onClick={() => updatePanelDomain.mutate(domain)}
                >
                  {updatePanelDomain.isPending ? 'Saving…' : 'Save domain'}
                </Button>
                {panelDomain.data?.domain ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!canManageResources || updatePanelDomain.isPending}
                    onClick={() => {
                      setDomain('');
                      updatePanelDomain.mutate('');
                    }}
                  >
                    Remove
                  </Button>
                ) : null}
              </div>
              {!canManageResources ? (
                <p className="text-xs text-muted-foreground">
                  Only organization owners and admins can change this setting.
                </p>
              ) : null}
            </CardContent>
          </Card>
          <PanelHttpAccessCard settings={panelHttp.data} canManage={canManageResources}
            pending={updatePanelHttp.isPending} error={panelHttp.isError}
            onChange={(enabled) => updatePanelHttp.mutate(enabled)} />
          <StatusPagesSettings />
        </div>) : null}

        {current.id === 'account' ? (<div className="mt-4 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Theme</CardTitle>
            </CardHeader>
            <CardContent className="flex gap-3">
              {(['light', 'dark'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTheme(t)}
                  className={cn(
                    'hover:border-primary/50 flex w-40 flex-col items-center gap-2 rounded-xl border p-4 transition-colors',
                    theme === t && 'border-primary ring-primary/30 ring-2',
                  )}
                >
                  {t === 'light' ? (
                    <Sun className="size-5" aria-hidden="true" />
                  ) : (
                    <Moon className="size-5" aria-hidden="true" />
                  )}
                  <span className="text-sm font-medium capitalize">{t}</span>
                </button>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Account</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Name</Label>
                  <Input defaultValue={user?.name ?? ''} className="max-w-sm" />
                </div>
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input
                    defaultValue={user?.email ?? ''}
                    className="max-w-sm"
                    readOnly
                  />
                </div>
              </div>
              <Separator />
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground text-sm">Your role:</span>
                <Badge>{user?.role ?? 'owner'}</Badge>
              </div>
            </CardContent>
          </Card>
        </div>) : null}

        {current.id === 'security' ? (<div className="mt-4 space-y-4">
          <TwoFactorSettings />
          <SessionsSettings />
          {user?.role === 'owner' ? <SsoSettings /> : null}
        </div>) : null}

        {current.id === 'developer' ? (<div className="mt-4 space-y-4">
          <ApiTokensSettings />
          <McpConnectCard domain={panelHttp.data?.domain ?? ''} />
          <ConnectedAppsSettings
            grants={oauthGrants.data ?? []}
            revoking={revokeGrant.isPending}
            onRevoke={(id) => revokeGrant.mutate(id)}
          />
        </div>) : null}

        {current.id === 'branding' ? (<div className="mt-4">
          {canManageResources ? <BrandingSettings /> : null}
        </div>) : null}

        {current.id === 'backups' ? (<div className="mt-4">
          <BackupTargetsSettings />
        </div>) : null}

        {current.id === 'notifications' ? (<div className="mt-4 space-y-4">
          <BrowserNotificationsCard />
          <NotificationChannelsSettings />
        </div>) : null}
    </div>
  );
}
