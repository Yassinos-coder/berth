import { useEffect, useRef, useState } from 'react';
import { useConfigDetection } from '@/hooks/useConfigQueries';
import { ConfigDraftRules, type ConfigDraftForm } from '@/features/config/configDraftRules';
import { ConfigStackRules } from '@/features/config/configStackRules';
import type { CreateConfigStackPayload } from '@/services/configService';

interface ConfigDraftInput {
  /** Empty when the source is not a repository: nothing is detected. */
  repo: string;
  branch: string;
  rootDirectory: string;
  form: ConfigDraftForm;
  defaults: ConfigDraftForm;
  /** Writes the file's settings into the form, once per detected file. */
  onPrefill: (form: ConfigDraftForm) => void;
}

/**
 * The berth.json side of the New Service form: detection, prefill, the
 * changes the user made over the file, and the stack deploy request.
 */
export function useConfigDraft({ repo, branch, rootDirectory, form, defaults, onPrefill }: ConfigDraftInput) {
  const detection = useConfigDetection(repo, branch, rootDirectory);
  const [enabled, setEnabled] = useState(true);
  const [skipped, setSkipped] = useState<Record<string, boolean>>({});
  const [secrets, setSecrets] = useState<Record<string, Record<string, string>>>({});
  const prefilledFor = useRef('');

  const data = detection.data;
  const valid = Boolean(data?.found && data.errors.length === 0 && data.services.length > 0);
  const active = valid && enabled;
  const single = active && data?.mode === 'single' ? data.services[0] : undefined;
  const fileKey = data?.found ? `${repo}@${branch}:${data.path}:${data.sha ?? ''}` : '';

  // Prefill once per detected file, so the user's edits are not overwritten on refetch.
  useEffect(() => {
    if (!single || !fileKey || prefilledFor.current === fileKey) return;
    prefilledFor.current = fileKey;
    onPrefill(ConfigDraftRules.prefill(single.config, defaults));
  }, [single, fileKey, onPrefill, defaults]);

  const changes = single ? ConfigDraftRules.changes(single.config, form, defaults) : [];
  const patch = single ? ConfigDraftRules.patch(single.config, form, defaults) : undefined;
  const updatedText = data && patch ? ConfigDraftRules.updatedText(data, { '': patch }) : undefined;

  const choices = (name: string) => ({ skipped, secrets, name, patch });

  return {
    detection: data,
    loading: detection.isLoading,
    enabled,
    setEnabled,
    active,
    mode: active ? data?.mode : undefined,
    entries: active ? data!.services : [],
    changes,
    updatedText,
    skipped,
    setSkip: (key: string, skip: boolean) => setSkipped((current) => ({ ...current, [key]: skip })),
    secrets,
    setSecret: (key: string, name: string, value: string) =>
      setSecrets((current) => ({ ...current, [key]: { ...current[key], [name]: value } })),
    dependencyWarnings: active ? ConfigStackRules.dependencyWarnings(data!.services, skipped) : [],
    /** Why the berth.json deploy cannot go ahead yet, or null. */
    problem(name: string): string | null {
      if (!active || !data) return null;
      const blocked = changes.find((change) => change.blocked);
      if (blocked) return `berth.json sets ${blocked.label.toLowerCase()}. Remove it from the file to change it here.`;
      if (data.mode === 'single' && !name.trim()) return 'Give your service a name';
      return ConfigStackRules.problem(data.services, choices(name));
    },
    payload(name: string, target: { serverId: string; environmentId?: string }): CreateConfigStackPayload {
      return {
        serverId: target.serverId,
        environmentId: target.environmentId,
        repo,
        branch,
        path: data?.path,
        services: ConfigStackRules.services(data?.services ?? [], choices(name)),
      };
    },
  };
}
