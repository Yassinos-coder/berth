import type { ServiceConfig } from './schema.js';

export type ConfigMode = 'single' | 'multi';

/** A problem in the file, with a dotted path such as `resources.memoryMb`. */
export interface ConfigIssue {
  path: string;
  message: string;
}

/** One service from the file. `key` is null in a single-service file. */
export interface ConfigServiceEntry {
  key: string | null;
  config: ServiceConfig;
}

export interface ParsedConfig {
  mode: ConfigMode;
  services: ConfigServiceEntry[];
}

export type ConfigParseResult =
  | ({ ok: true; warnings: ConfigIssue[] } & ParsedConfig)
  | { ok: false; errors: ConfigIssue[] };

export interface ConfigReference {
  service: string;
  variable: string;
}

/** What a newer file stopped managing, so the panel can remove it. */
export interface ConfigRemovals {
  envKeys: string[];
  domains: string[];
}

export type ConfigValue = string | number | boolean | string[] | Record<string, unknown> | undefined;
