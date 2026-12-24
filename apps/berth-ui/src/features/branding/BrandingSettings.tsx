import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { ImageField } from '@/features/branding/ImageField';
import { useBranding, useSaveBranding } from '@/hooks/useBranding';
import { CleatMark } from '@/layout/BrandMark';
import type { Branding } from '@/services/brandingService';

function BrandingForm({ initial }: { initial: Branding }) {
  const save = useSaveBranding();
  const [name, setName] = useState(initial.name ?? '');
  const [pageTitle, setPageTitle] = useState(initial.pageTitle ?? '');
  const [logo, setLogo] = useState(initial.logo);
  const [favicon, setFavicon] = useState(initial.favicon);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({ name: name.trim() || null, pageTitle: pageTitle.trim() || null, logo, favicon });
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="brand-name">Panel name</Label>
          <Input id="brand-name" value={name} maxLength={40} placeholder="Berth" onChange={(event) => setName(event.target.value)} />
          <p className="text-muted-foreground text-xs">Shown in the sidebar and on the sign-in screens.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="brand-title">Browser tab title</Label>
          <Input id="brand-title" value={pageTitle} maxLength={80} placeholder={name.trim() || 'Berth'} onChange={(event) => setPageTitle(event.target.value)} />
          <p className="text-muted-foreground text-xs">Leave empty to use the panel name.</p>
        </div>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <ImageField
          id="brand-logo"
          label="Logo"
          hint="A square image works best. PNG, JPEG, WebP or SVG."
          value={logo}
          fallback={<CleatMark className="text-muted-foreground size-8" />}
          size={128}
          maxLength={60_000}
          onChange={setLogo}
        />
        <ImageField
          id="brand-favicon"
          label="Favicon"
          hint="The small icon on the browser tab. Without one, the logo is used."
          value={favicon}
          fallback={logo ? <img src={logo} alt="" className="size-6 object-contain" /> : <CleatMark className="text-muted-foreground size-6" />}
          size={64}
          maxLength={24_000}
          onChange={setFavicon}
        />
      </div>

      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
        Save branding
      </Button>
    </form>
  );
}

export function BrandingSettings() {
  const branding = useBranding();
  return (
    <Card>
      <CardHeader>
        <CardTitle>White label</CardTitle>
        <CardDescription>Your name and images instead of Berth&rsquo;s. Everyone who opens the panel sees them.</CardDescription>
      </CardHeader>
      <CardContent>
        {/* Cached values are only a first paint: editing them could overwrite a newer save. */}
        {branding.data && !branding.isPlaceholderData ? (
          <BrandingForm initial={branding.data} />
        ) : branding.error ? (
          <p className="text-destructive text-sm">{branding.error.message}</p>
        ) : (
          <Skeleton className="h-64 w-full" />
        )}
      </CardContent>
    </Card>
  );
}
