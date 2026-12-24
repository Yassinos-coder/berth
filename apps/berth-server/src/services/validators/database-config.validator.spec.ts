import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { DatabaseSettingsUtil } from '../../common/database/database-settings.util';
import { DatabaseConfigValidator } from './database-config.validator';

describe('database settings', () => {
  it('cleans up the lines typed in', () => {
    expect(
      DatabaseConfigValidator.settings('postgres', ['# tuning', '', ' max_connections = 200 ']),
    ).toEqual(['max_connections=200']);
  });

  it.each(['max_connections', '-c=1', 'a b=1', 'shared_buffers=1\n2'])('rejects %j', (line) => {
    expect(() => DatabaseConfigValidator.settings('postgres', [line])).toThrow(BadRequestException);
  });

  it('keeps the settings Berth relies on out of reach', () => {
    expect(() => DatabaseConfigValidator.settings('redis', ['requirepass=x'])).toThrow(/managed by Berth/);
    expect(() => DatabaseConfigValidator.settings('postgres', ['data-directory=/tmp'])).toThrow(/managed by Berth/);
  });

  it('turns them into the arguments each server understands', () => {
    expect(DatabaseSettingsUtil.command('postgres', ['max_connections=200'], [])).toEqual([
      'postgres',
      '-c',
      'max_connections=200',
    ]);
    expect(DatabaseSettingsUtil.command('mariadb', ['max-connections=200'], [])).toEqual([
      'mariadbd',
      '--max-connections=200',
    ]);
    expect(DatabaseSettingsUtil.command('redis', ['save=900 1'], ['redis-server', '--requirepass', 'p'])).toEqual([
      'redis-server',
      '--requirepass',
      'p',
      '--save',
      '900',
      '1',
    ]);
  });

  it('leaves the command alone when there is nothing to add', () => {
    expect(DatabaseSettingsUtil.command('postgres', [], [])).toEqual([]);
    expect(DatabaseSettingsUtil.command('minio', ['a=1'], ['server'])).toEqual(['server']);
  });
});

describe('startup scripts', () => {
  const script = (name: string, content = 'SELECT 1;') => ({ name, content });

  it('accepts plain file names and normalises line endings', () => {
    expect(DatabaseConfigValidator.scripts('postgres', [script('01-roles.sql', 'a\r\nb')])).toEqual([
      script('01-roles.sql', 'a\nb'),
    ]);
  });

  it.each(['../escape.sql', 'a/b.sql', '.hidden.sql', 'notes.txt', ''])('rejects the name %j', (name) => {
    expect(() => DatabaseConfigValidator.scripts('postgres', [script(name)])).toThrow(BadRequestException);
  });

  it('rejects duplicates, oversized files and databases that run none', () => {
    expect(() => DatabaseConfigValidator.scripts('postgres', [script('a.sql'), script('a.sql')])).toThrow(/Two/);
    expect(() => DatabaseConfigValidator.scripts('mysql', [script('a.sql', 'x'.repeat(70_000))])).toThrow(/64 KB/);
    expect(() => DatabaseConfigValidator.scripts('redis', [script('a.sh')])).toThrow(BadRequestException);
  });
});
