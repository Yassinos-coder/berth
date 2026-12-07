import type { ConfigValue } from './interfaces.js';
import type { ServiceConfig } from './schema.js';

/**
 * Every setting a berth.json can manage, in file order. Env variables are
 * managed one by one as `env.<KEY>`, so each can be overridden on its own.
 */
export const SCALAR_PATHS = [
  'image',
  'build.builder',
  'build.rootDirectory',
  'build.dockerfilePath',
  'build.buildCommand',
  'build.targetPlatform',
  'deploy.startCommand',
  'deploy.releaseCommand',
  'deploy.command',
  'deploy.replicas',
  'deploy.autoscale',
  'deploy.strategy',
  'deploy.stopGracePeriodSeconds',
  'deploy.autoRollback',
  'resources.cpuCores',
  'resources.memoryMb',
  'resources.cpuShares',
  'resources.diskGb',
  'networking.port',
  'networking.public',
  'networking.domains',
  'volume.path',
  'previews.enabled',
  'alerts.muted',
] as const;

export type ScalarPath = (typeof SCALAR_PATHS)[number];

const ENV_PATH = /^env\.([A-Za-z_][A-Za-z0-9_]*)$/;

type Group = Record<string, unknown>;

/** Reads and writes berth.json settings by dotted path, never mutating its input. */
export class ConfigFields {
  static managedPaths(config: ServiceConfig): string[] {
    const scalars = SCALAR_PATHS.filter((path) => ConfigFields.get(config, path) !== undefined);
    const env = Object.keys(config.env ?? {}).map((key) => `env.${key}`);
    return [...scalars, ...env];
  }

  static isPath(path: string): boolean {
    return (SCALAR_PATHS as readonly string[]).includes(path) || ENV_PATH.test(path);
  }

  static get(config: ServiceConfig, path: string): ConfigValue {
    const [group, field] = ConfigFields.split(path);
    const container = config as Record<string, unknown>;
    if (field === undefined) return container[group] as ConfigValue;
    return (container[group] as Group | undefined)?.[field] as ConfigValue;
  }

  static set(config: ServiceConfig, path: string, value: ConfigValue): ServiceConfig {
    const [group, field] = ConfigFields.split(path);
    const next: Record<string, unknown> = { ...config };
    if (field === undefined) {
      if (value === undefined) delete next[group];
      else next[group] = value;
      return next as ServiceConfig;
    }
    const groupValue: Group = { ...((next[group] as Group | undefined) ?? {}) };
    if (value === undefined) delete groupValue[field];
    else groupValue[field] = value;
    if (Object.keys(groupValue).length === 0) delete next[group];
    else next[group] = groupValue;
    return next as ServiceConfig;
  }

  /** Writes every setting the patch declares over the file; the rest of the file stays. */
  static merge(file: ServiceConfig, patch: ServiceConfig): ServiceConfig {
    return ConfigFields.managedPaths(patch).reduce(
      (config, path) => ConfigFields.set(config, path, ConfigFields.get(patch, path)),
      file,
    );
  }

  private static split(path: string): [string, string | undefined] {
    if (!ConfigFields.isPath(path)) throw new Error(`Unknown config path: ${path}`);
    const dot = path.indexOf('.');
    return dot === -1 ? [path, undefined] : [path.slice(0, dot), path.slice(dot + 1)];
  }
}
