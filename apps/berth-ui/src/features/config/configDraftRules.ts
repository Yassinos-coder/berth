import { ConfigExporter, ConfigFields, type ConfigValue, type ServiceConfig } from '@berth/config';
import type { ConfigDetection } from '@/interfaces';

/** The New Service form fields a berth.json can fill. */
export interface ConfigDraftForm {
  cpuCores: number;
  memoryMb: number;
  storageEnabled: boolean;
  diskGb: number;
  volumePath: string;
  domain: string;
  dockerfilePath: string;
}

/** One setting the form changed away from berth.json. */
export interface ConfigDraftChange {
  path: string;
  label: string;
  fileValue: string;
  formValue: string;
  /** The form removes a setting the file declares: only editing the file can do that. */
  blocked: boolean;
}

const FIELDS: { path: string; label: string }[] = [
  { path: 'resources.cpuCores', label: 'CPU cores' },
  { path: 'resources.memoryMb', label: 'Memory (MB)' },
  { path: 'resources.diskGb', label: 'Storage (GB)' },
  { path: 'volume.path', label: 'Volume folder' },
  { path: 'networking.domains', label: 'Domains' },
  { path: 'build.dockerfilePath', label: 'Dockerfile' },
];

/**
 * Compares the New Service form with a berth.json. Changes made in the form
 * become overrides: they win over the file, but the file is not rewritten.
 */
export class ConfigDraftRules {
  static prefill(config: ServiceConfig, defaults: ConfigDraftForm): ConfigDraftForm {
    const volumePath = config.volume?.path;
    return {
      cpuCores: config.resources?.cpuCores ?? defaults.cpuCores,
      memoryMb: config.resources?.memoryMb ?? defaults.memoryMb,
      storageEnabled: Boolean(volumePath) || defaults.storageEnabled,
      diskGb: config.resources?.diskGb ?? defaults.diskGb,
      volumePath: volumePath ?? defaults.volumePath,
      domain: config.networking?.domains?.[0] ?? defaults.domain,
      dockerfilePath: config.build?.dockerfilePath ?? defaults.dockerfilePath,
    };
  }

  static changes(config: ServiceConfig, form: ConfigDraftForm, defaults: ConfigDraftForm): ConfigDraftChange[] {
    const before = ConfigDraftRules.values(config, ConfigDraftRules.prefill(config, defaults));
    const after = ConfigDraftRules.values(config, form);
    return FIELDS.filter(({ path }) => !ConfigDraftRules.same(before[path], after[path])).map(({ path, label }) => ({
      path,
      label,
      fileValue: ConfigDraftRules.format(before[path]),
      formValue: ConfigDraftRules.format(after[path]),
      blocked: after[path] === undefined,
    }));
  }

  /** The changed settings as a berth.json patch, or undefined when the form matches the file. */
  static patch(config: ServiceConfig, form: ConfigDraftForm, defaults: ConfigDraftForm): ServiceConfig | undefined {
    const changes = ConfigDraftRules.changes(config, form, defaults).filter((change) => !change.blocked);
    if (changes.length === 0) return undefined;
    const after = ConfigDraftRules.values(config, form);
    let patch: ServiceConfig = {};
    for (const change of changes) patch = ConfigFields.set(patch, change.path, after[change.path]);
    if (patch.build?.dockerfilePath && config.build?.builder !== 'dockerfile') {
      patch = ConfigFields.set(patch, 'build.builder', 'dockerfile');
    }
    return patch;
  }

  static missingSecrets(config: ServiceConfig, values: Record<string, string>): string[] {
    return (config.secrets ?? []).filter((key) => !values[key]?.trim());
  }

  /** The file text with patches applied, keyed by service key ('' for a single-service file). */
  static updatedText(detection: ConfigDetection, patches: Record<string, ServiceConfig | undefined>): string {
    return ConfigExporter.toText({
      mode: detection.mode ?? 'single',
      services: detection.services.map((entry) => {
        const patch = patches[entry.key ?? ''];
        return { key: entry.key, config: patch ? ConfigFields.merge(entry.config, patch) : entry.config };
      }),
    });
  }

  private static values(config: ServiceConfig, form: ConfigDraftForm): Record<string, ConfigValue> {
    const otherDomains = config.networking?.domains?.slice(1) ?? [];
    const domain = form.domain.trim();
    return {
      'resources.cpuCores': form.cpuCores,
      'resources.memoryMb': form.memoryMb,
      'resources.diskGb': form.storageEnabled ? form.diskGb : undefined,
      'volume.path': form.storageEnabled ? form.volumePath.trim() || undefined : undefined,
      'networking.domains': domain ? [domain, ...otherDomains] : otherDomains,
      'build.dockerfilePath': form.dockerfilePath.trim() || undefined,
    };
  }

  private static same(a: ConfigValue, b: ConfigValue): boolean {
    if (Array.isArray(a) || Array.isArray(b)) return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
    return a === b;
  }

  private static format(value: ConfigValue): string {
    if (value === undefined) return 'not set';
    if (Array.isArray(value)) return value.length > 0 ? value.join(', ') : 'none';
    return String(value);
  }
}
