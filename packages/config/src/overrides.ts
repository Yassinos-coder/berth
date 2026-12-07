import { ConfigFields } from './fields.js';
import type { ConfigRemovals, ConfigValue } from './interfaces.js';
import type { ServiceConfig } from './schema.js';

/**
 * The override model: a setting the file manages but the panel changed is an
 * override, and overrides win over the file until someone reverts them.
 */
export class ConfigOverrides {
  /** File-managed settings whose current value differs from the file. */
  static diff(file: ServiceConfig, actual: ServiceConfig): string[] {
    return ConfigFields.managedPaths(file).filter(
      (path) => !ConfigOverrides.equal(ConfigFields.get(file, path), ConfigFields.get(actual, path)),
    );
  }

  /** The config to apply: the file, with each kept override taken from the service. */
  static effective(file: ServiceConfig, actual: ServiceConfig, overrides: string[]): ServiceConfig {
    return ConfigOverrides.retained(file, overrides).reduce(
      (config, path) => ConfigFields.set(config, path, ConfigFields.get(actual, path)),
      file,
    );
  }

  /** Overrides that still point at a setting the file manages. */
  static retained(file: ServiceConfig, overrides: string[]): string[] {
    const managed = new Set(ConfigFields.managedPaths(file));
    return overrides.filter((path) => managed.has(path));
  }

  /** Env keys and domains the previous file managed and the new one dropped. */
  static removed(previous: ServiceConfig, next: ServiceConfig, overrides: string[]): ConfigRemovals {
    const kept = new Set(overrides);
    const nextEnv = new Set(Object.keys(next.env ?? {}));
    const envKeys = Object.keys(previous.env ?? {}).filter(
      (key) => !nextEnv.has(key) && !kept.has(`env.${key}`),
    );
    const nextDomains = new Set(next.networking?.domains ?? []);
    const domains = kept.has('networking.domains')
      ? []
      : (previous.networking?.domains ?? []).filter((domain) => !nextDomains.has(domain));
    return { envKeys, domains };
  }

  static equal(a: ConfigValue, b: ConfigValue): boolean {
    return ConfigOverrides.stable(a) === ConfigOverrides.stable(b);
  }

  private static stable(value: ConfigValue): string {
    // An empty list (no domains, no command) means the same as no list.
    if (value === undefined || (Array.isArray(value) && value.length === 0)) return 'undefined';
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return JSON.stringify(value);
    const entries = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return JSON.stringify(Object.fromEntries(entries));
  }
}
