import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusPageDialog } from '@/features/status/StatusPageDialog';
import { useAuth } from '@/hooks/useAuth';
import { useDeleteStatusPage, useStatusPages } from '@/hooks/useStatusQueries';

export function StatusPagesSettings() {
  const pages = useStatusPages();
  const remove = useDeleteStatusPage();
  const role = useAuth().user?.role;
  const canManage = role === 'owner' || role === 'admin';

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle className="text-base">Public status pages</CardTitle>
        {canManage ? (
          <StatusPageDialog
            trigger={
              <Button size="sm">
                <Plus className="size-4" aria-hidden="true" /> New status page
              </Button>
            }
          />
        ) : null}
      </CardHeader>
      <CardContent>
        {pages.isError ? <p role="alert" className="text-destructive text-sm">{pages.error.message}</p> : null}
        {pages.data?.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Show your users what is up and what is not, with 90 days of uptime and your incident reports.
          </p>
        ) : null}
        {pages.data?.length ? (
          <ul className="divide-y">
            {pages.data.map((page) => {
              const href = page.domain ? `https://${page.domain}` : `/status/${page.slug}`;
              return (
                <li key={page.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      <span className="truncate">{page.title}</span>
                      {page.published ? null : <Badge variant="secondary">Offline</Badge>}
                    </p>
                    <p className="text-muted-foreground truncate text-xs">
                      {page.domain ?? `/status/${page.slug}`} · {page.serviceIds.length} {page.serviceIds.length === 1 ? 'service' : 'services'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {page.published ? (
                      <Button asChild variant="ghost" size="sm">
                        <a href={href} target="_blank" rel="noreferrer">
                          <ExternalLink className="size-4" aria-hidden="true" /> View
                        </a>
                      </Button>
                    ) : null}
                    {canManage ? (
                      <>
                        <StatusPageDialog
                          page={page}
                          trigger={
                            <Button variant="ghost" size="icon" aria-label={`Edit ${page.title}`}>
                              <Pencil className="size-4" aria-hidden="true" />
                            </Button>
                          }
                        />
                        <ConfirmDialog
                          title={`Delete ${page.title}?`}
                          description="The page goes offline and its incident history is removed."
                          confirmLabel="Delete status page"
                          onConfirm={() => remove.mutate(page.id)}
                          trigger={
                            <Button variant="ghost" size="icon" aria-label={`Delete ${page.title}`}>
                              <Trash2 className="size-4" aria-hidden="true" />
                            </Button>
                          }
                        />
                      </>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
