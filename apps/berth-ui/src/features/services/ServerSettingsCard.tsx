import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { settingLines } from '@/features/services/databaseOptions';
import { servicesService } from '@/services/servicesService';
import { notify } from '@/lib/toast';

/** Start settings of a database made from a template. */
export function ServerSettingsCard({ serviceId }: { serviceId: string }) {
  const client = useQueryClient();
  const current = useQuery({
    queryKey: ['server-settings', serviceId],
    queryFn: () => servicesService.serverSettings(serviceId),
  });
  const [draft, setDraft] = useState<string | null>(null);
  const saved = current.data?.settings.join('\n') ?? '';
  const save = useMutation({
    mutationFn: (text: string) => servicesService.saveServerSettings(serviceId, settingLines(text)),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['server-settings', serviceId] });
      setDraft(null);
      notify.success('Settings saved. The database is restarting.');
    },
    onError: (error: Error) => notify.error(error.message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          Server settings
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-muted-foreground text-sm">
          One name=value per line. Saving restarts the database. A setting it does not know keeps it from starting.
        </p>
        <Textarea
          aria-label="Server settings"
          value={draft ?? saved}
          onChange={(event) => setDraft(event.target.value)}
          disabled={current.isLoading}
          spellCheck={false}
          className="font-mono"
        />
        <Button
          size="sm"
          disabled={draft === null || draft === saved || save.isPending}
          onClick={() => draft !== null && save.mutate(draft)}
        >
          Save and restart
        </Button>
      </CardContent>
    </Card>
  );
}
