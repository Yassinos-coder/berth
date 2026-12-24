import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { STATUS_LOCALES } from '@/features/status/locales';
import { StatusLocaleUtil } from '@/features/status/statusLocale';
import { useServices } from '@/hooks/useServicesQueries';
import { useSaveStatusPage, useStatusDnsCheck } from '@/hooks/useStatusQueries';
import { cn } from '@/lib/utils';
import type { StatusLocale, StatusPage, StatusPageInput } from '@/interfaces/status';

const toSlug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export function StatusPageDialog({ page, trigger }: { page?: StatusPage; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{page ? 'Edit status page' : 'New status page'}</DialogTitle>
          <DialogDescription>Anyone with the address can read it, without signing in.</DialogDescription>
        </DialogHeader>
        <StatusPageForm page={page} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function StatusPageForm({ page, onDone }: { page?: StatusPage; onDone: () => void }) {
  const services = useServices();
  const save = useSaveStatusPage();
  const [form, setForm] = useState<StatusPageInput>({
    title: page?.title ?? '',
    slug: page?.slug ?? '',
    description: page?.description ?? '',
    domain: page?.domain ?? '',
    published: page?.published ?? true,
    serviceIds: page?.serviceIds ?? [],
    serviceNames: page?.serviceNames ?? {},
    locales: page?.locales ?? ['en'],
  });
  // The address follows the title until someone types one.
  const [slugTouched, setSlugTouched] = useState(Boolean(page));
  const set = (patch: Partial<StatusPageInput>) => setForm((current) => ({ ...current, ...patch }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({ id: page?.id, input: form }, { onSuccess: onDone });
  };

  const toggle = (id: string, chosen: boolean) =>
    set({ serviceIds: chosen ? [...form.serviceIds, id] : form.serviceIds.filter((other) => other !== id) });

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="status-title" label="Title">
          <Input
            id="status-title"
            required
            maxLength={80}
            value={form.title}
            placeholder="HayatID Status"
            onChange={(event) =>
              set({ title: event.target.value, ...(slugTouched ? {} : { slug: toSlug(event.target.value) }) })
            }
          />
        </Field>
        <Field id="status-slug" label="Address" hint={`/status/${form.slug || 'your-page'}`}>
          <Input
            id="status-slug"
            required
            maxLength={80}
            value={form.slug}
            onChange={(event) => {
              setSlugTouched(true);
              set({ slug: event.target.value });
            }}
          />
        </Field>
      </div>

      <Field id="status-description" label="Description (optional)">
        <Input id="status-description" maxLength={500} value={form.description} onChange={(event) => set({ description: event.target.value })} />
      </Field>

      <Field id="status-domain" label="Custom domain (optional)">
        <Input
          id="status-domain"
          value={form.domain}
          placeholder="status.example.com"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(event) => set({ domain: event.target.value })}
        />
        <DomainHint domain={form.domain} />
      </Field>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Services shown</legend>
        <p className="text-muted-foreground text-xs">Give a service a public name to hide its internal one.</p>
        <ul className="max-h-60 divide-y overflow-y-auto rounded-md border">
          {(services.data ?? []).map((service) => {
            const chosen = form.serviceIds.includes(service.id);
            return (
              <li key={service.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
                <label className="flex min-h-9 min-w-0 flex-1 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    className="accent-primary size-4 shrink-0"
                    checked={chosen}
                    onChange={(event) => toggle(service.id, event.target.checked)}
                  />
                  <span className="truncate">{service.name}</span>
                </label>
                {chosen ? (
                  <Input
                    aria-label={`Public name for ${service.name}`}
                    className="h-8 w-full sm:w-52"
                    maxLength={60}
                    placeholder="Public name"
                    value={form.serviceNames[service.id] ?? ''}
                    onChange={(event) => set({ serviceNames: { ...form.serviceNames, [service.id]: event.target.value } })}
                  />
                ) : null}
              </li>
            );
          })}
          {services.data?.length === 0 ? <li className="text-muted-foreground p-3 text-sm">No services yet.</li> : null}
        </ul>
      </fieldset>

      <LanguagePicker locales={form.locales} onChange={(locales) => set({ locales })} />

      <div className="flex items-center justify-between gap-4">
        <Label htmlFor="status-published">Page is online</Label>
        <Switch id="status-published" checked={form.published} onCheckedChange={(published) => set({ published })} />
      </div>

      {save.isError ? <p role="alert" className="text-destructive text-sm">{save.error.message}</p> : null}

      <DialogFooter>
        <Button type="submit" disabled={save.isPending || !form.title.trim() || !form.slug.trim()}>
          {page ? 'Save changes' : 'Create status page'}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? <p className="text-muted-foreground truncate font-mono text-xs">{hint}</p> : null}
    </div>
  );
}

/** The first language in the list is the default one. */
function LanguagePicker({ locales, onChange }: { locales: StatusLocale[]; onChange: (locales: StatusLocale[]) => void }) {
  const toggle = (code: StatusLocale, chosen: boolean) =>
    onChange(chosen ? [...locales, code] : locales.filter((other) => other !== code));

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Languages</legend>
      <p className="text-muted-foreground text-xs">
        Visitors get their browser’s language if it is ticked. What you write yourself is not translated.
      </p>
      <ul className="grid grid-cols-2 gap-x-3 rounded-md border px-3 py-1 sm:grid-cols-3">
        {StatusLocaleUtil.all().map((code) => (
          <li key={code}>
            <label className="flex min-h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-primary size-4 shrink-0"
                checked={locales.includes(code)}
                // A page always speaks at least one language.
                disabled={locales.length === 1 && locales[0] === code}
                onChange={(event) => toggle(code, event.target.checked)}
              />
              <span lang={code} className="truncate">{STATUS_LOCALES[code].name}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="status-default-language">Default language</Label>
        <select
          id="status-default-language"
          value={locales[0]}
          onChange={(event) => {
            const first = event.target.value as StatusLocale;
            onChange([first, ...locales.filter((other) => other !== first)]);
          }}
          className="bg-background focus-visible:ring-ring/50 h-9 rounded-md border px-2 text-sm outline-none focus-visible:ring-[3px]"
        >
          {locales.map((code) => (
            <option key={code} value={code}>{STATUS_LOCALES[code].name}</option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}

function DomainHint({ domain }: { domain: string }) {
  const check = useStatusDnsCheck(domain);
  const message = domain.trim()
    ? check.data?.message
    : 'Point an A record at the panel server. The domain then shows only this page, over HTTPS.';
  if (!message) return null;
  return (
    <p role="status" className={cn('text-xs', check.data?.status === 'ok' ? 'text-success' : check.data ? 'text-warning' : 'text-muted-foreground')}>
      {message}
    </p>
  );
}
