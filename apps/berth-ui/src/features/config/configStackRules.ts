import type { ServiceConfig } from '@berth/config';
import type { ConfigEntry } from '@/interfaces';
import type { ConfigSecretValue, ConfigStackServiceInput } from '@/services/configService';

/** What the user chose for each service of a berth.json, keyed by service key ('' in a single-service file). */
export interface ConfigStackChoices {
  skipped: Record<string, boolean>;
  secrets: Record<string, Record<string, string>>;
  /** Service name, for a single-service file (a multi-service file names services by key). */
  name?: string;
  /** Form changes to a single-service file, in berth.json shape. */
  patch?: ServiceConfig;
}

/** Turns the berth.json review choices into the stack deploy request. */
export class ConfigStackRules {
  static services(entries: ConfigEntry[], choices: ConfigStackChoices): ConfigStackServiceInput[] {
    return entries.map((entry) => {
      if (entry.key === null) {
        return {
          name: choices.name?.trim(),
          secrets: ConfigStackRules.secretValues(entry, choices.secrets['']),
          ...(choices.patch ? { overrides: choices.patch } : {}),
        };
      }
      const skip = Boolean(choices.skipped[entry.key]);
      return {
        key: entry.key,
        skip,
        secrets: skip ? [] : ConfigStackRules.secretValues(entry, choices.secrets[entry.key]),
      };
    });
  }

  /** Why the stack cannot be deployed yet, or null. */
  static problem(entries: ConfigEntry[], choices: ConfigStackChoices): string | null {
    const deployed = entries.filter((entry) => !choices.skipped[entry.key ?? '']);
    if (deployed.length === 0) return 'Choose at least one service to deploy';
    for (const entry of deployed) {
      const values = choices.secrets[entry.key ?? ''] ?? {};
      const missing = (entry.config.secrets ?? []).filter((name) => !values[name]?.trim());
      if (missing.length > 0) return `${entry.key ?? 'This service'} needs a value for ${missing.join(', ')}`;
    }
    return null;
  }

  /** ${{ svc.VAR }} references to services the user chose not to deploy. */
  static dependencyWarnings(entries: ConfigEntry[], skipped: Record<string, boolean>): string[] {
    return entries
      .filter((entry) => entry.key !== null && !skipped[entry.key])
      .flatMap((entry) =>
        entry.dependencies
          .filter((dependency) => skipped[dependency])
          .map((dependency) => `${entry.key} uses variables from ${dependency}, which is not deployed`),
      );
  }

  private static secretValues(entry: ConfigEntry, values: Record<string, string> | undefined): ConfigSecretValue[] {
    return (entry.config.secrets ?? [])
      .filter((key) => values?.[key]?.trim())
      .map((key) => ({ key, value: values![key] }));
  }
}
