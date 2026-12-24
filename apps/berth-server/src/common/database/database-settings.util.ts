/** Template kinds whose server takes settings as start arguments. */
const PREFIXES: Record<string, string> = {
  postgres: 'postgres',
  timescaledb: 'postgres',
  mysql: 'mysqld',
  mariadb: 'mariadbd',
  mongo: 'mongod',
  redis: 'redis-server',
  valkey: 'valkey-server',
  keydb: 'keydb-server',
};

/** Images that run the files in /docker-entrypoint-initdb.d when their data directory is empty. */
const SCRIPTED = new Set(['postgres', 'timescaledb', 'mysql', 'mariadb', 'mongo']);

export class DatabaseSettingsUtil {
  static takesSettings(kind: string | null | undefined): boolean {
    return Boolean(kind && PREFIXES[kind]);
  }

  static takesScripts(kind: string | null | undefined): boolean {
    return Boolean(kind && SCRIPTED.has(kind));
  }

  /** `base` is the start command the service would have without settings (the Redis password, say). */
  static command(kind: string | null | undefined, settings: string[], base: string[]): string[] {
    if (!kind || !PREFIXES[kind] || settings.length === 0) return base;
    const args = settings.flatMap((setting) => DatabaseSettingsUtil.argument(kind, setting));
    return [...(base.length > 0 ? base : [PREFIXES[kind]]), ...args];
  }

  private static argument(kind: string, setting: string): string[] {
    const cut = setting.indexOf('=');
    const name = setting.slice(0, cut);
    const value = setting.slice(cut + 1);
    if (kind === 'postgres' || kind === 'timescaledb') return ['-c', `${name}=${value}`];
    if (kind === 'mysql' || kind === 'mariadb') return [`--${name}=${value}`];
    if (kind === 'mongo') return value ? [`--${name}`, value] : [`--${name}`];
    // Redis reads each word of a multi-value setting (`save 900 1`) as its own argument.
    return [`--${name}`, ...value.split(/\s+/).filter(Boolean)];
  }
}
