import { CONFIG_SCHEMA_URL } from './constants.js';
import { SCALAR_PATHS } from './fields.js';
import type { ParsedConfig } from './interfaces.js';
import type { ServiceConfig } from './schema.js';

const TOP_LEVEL_ORDER = ['image', 'template', 'build', 'deploy', 'resources', 'networking', 'volume', 'env', 'secrets', 'previews', 'alerts'];

/** Writes services back out as berth.json text, with a stable key order. */
export class ConfigExporter {
  static toText(parsed: ParsedConfig): string {
    const body =
      parsed.mode === 'single'
        ? { $schema: CONFIG_SCHEMA_URL, ...ConfigExporter.normalize(parsed.services[0]?.config ?? {}) }
        : {
            $schema: CONFIG_SCHEMA_URL,
            services: Object.fromEntries(
              parsed.services.map((service) => [service.key ?? 'app', ConfigExporter.normalize(service.config)]),
            ),
          };
    return `${JSON.stringify(body, null, 2)}\n`;
  }

  /** Orders keys and drops empty groups so two exports of one config are identical. */
  static normalize(config: ServiceConfig): Record<string, unknown> {
    const source = config as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const key of TOP_LEVEL_ORDER) {
      const value = ConfigExporter.normalizeGroup(key, source[key]);
      if (value !== undefined) result[key] = value;
    }
    return result;
  }

  private static normalizeGroup(key: string, value: unknown): unknown {
    if (value === undefined || value === null) return undefined;
    if (key === 'secrets') {
      const list = [...new Set(value as string[])].sort();
      return list.length > 0 ? list : undefined;
    }
    if (key === 'env') {
      const entries = Object.entries(value as Record<string, string>).sort(([a], [b]) => a.localeCompare(b));
      return entries.length > 0 ? Object.fromEntries(entries) : undefined;
    }
    if (typeof value !== 'object' || Array.isArray(value)) return value;

    const group = value as Record<string, unknown>;
    const order = SCALAR_PATHS.filter((path) => path.startsWith(`${key}.`)).map((path) => path.slice(key.length + 1));
    const ordered: Record<string, unknown> = {};
    for (const field of order) {
      if (group[field] !== undefined) ordered[field] = group[field];
    }
    return Object.keys(ordered).length > 0 ? ordered : undefined;
  }
}
