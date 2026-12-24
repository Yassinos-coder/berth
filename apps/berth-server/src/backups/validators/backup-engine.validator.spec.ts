import { describe, expect, it } from 'vitest';
import { BackupEngineValidator, type EngineHints } from './backup-engine.validator';

const hints = (over: Partial<EngineHints>): EngineHints => ({
  name: 'thing',
  templateKind: null,
  image: null,
  envKeys: [],
  containerPort: null,
  ...over,
});

describe('BackupEngineValidator', () => {
  it('reads the template, then the image', () => {
    expect(BackupEngineValidator.engine(hints({ templateKind: 'timescaledb' }))).toBe('postgres');
    expect(BackupEngineValidator.engine(hints({ image: 'docker.io/library/mariadb' }))).toBe('mariadb');
    expect(BackupEngineValidator.engine(hints({ templateKind: 'minio' }))).toBe('volume');
  });

  it('recognises a database built from a repository, with its own port', () => {
    const built = hints({ name: 'shop-postgres', envKeys: ['POSTGRES_PASSWORD'], containerPort: 41522 });
    expect(BackupEngineValidator.suggest(built)).toEqual({ engine: 'postgres', port: 41522 });
    expect(BackupEngineValidator.engine(hints({ name: 'cache-redis' }))).toBe('redis');
  });

  it('falls back to the files', () => {
    expect(BackupEngineValidator.suggest(hints({ name: 'storage', containerPort: 9000 }))).toEqual({ engine: 'volume', port: 0 });
  });
});
