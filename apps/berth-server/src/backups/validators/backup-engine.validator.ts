import type { BackupEngine } from '@berth/protocol';
import { matchDatabaseTemplate } from '../../common/database/database-catalog';

export interface EngineHints {
  name: string;
  templateKind: string | null;
  image: string | null;
  envKeys: string[];
  containerPort: number | null;
}

const BY_KIND: Record<string, BackupEngine> = {
  postgres: 'postgres',
  timescaledb: 'postgres',
  mysql: 'mysql',
  mariadb: 'mariadb',
  mongo: 'mongo',
  redis: 'redis',
  valkey: 'redis',
  keydb: 'redis',
};

/** Databases built from a repository have no template or image to go by, only their variables. */
const BY_ENV: [string, BackupEngine][] = [
  ['POSTGRES_PASSWORD', 'postgres'],
  ['MARIADB_ROOT_PASSWORD', 'mariadb'],
  ['MYSQL_ROOT_PASSWORD', 'mysql'],
  ['MONGO_INITDB_ROOT_USERNAME', 'mongo'],
  ['REDIS_PASSWORD', 'redis'],
];

const BY_NAME: [RegExp, BackupEngine][] = [
  [/postgres|(^|-)pg($|-)/i, 'postgres'],
  [/maria/i, 'mariadb'],
  [/mysql/i, 'mysql'],
  [/mongo/i, 'mongo'],
  [/redis|valkey|keydb/i, 'redis'],
];

export class BackupEngineValidator {
  static engine(hints: EngineHints): BackupEngine {
    const kind = hints.templateKind ?? (hints.image ? matchDatabaseTemplate(hints.image)?.kind : undefined);
    if (kind && BY_KIND[kind]) return BY_KIND[kind];
    // A known template that is not a database, such as a bucket, is its files.
    if (kind) return 'volume';
    const byEnv = BY_ENV.find(([key]) => hints.envKeys.includes(key));
    if (byEnv) return byEnv[1];
    return BY_NAME.find(([pattern]) => pattern.test(hints.name))?.[1] ?? 'volume';
  }

  static suggest(hints: EngineHints): { engine: BackupEngine; port: number } {
    const engine = BackupEngineValidator.engine(hints);
    return { engine, port: engine === 'volume' ? 0 : (hints.containerPort ?? 0) };
  }
}
