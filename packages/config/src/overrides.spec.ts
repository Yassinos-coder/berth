import { describe, expect, it } from 'vitest';
import { ConfigFields } from './fields.js';
import { ConfigOverrides } from './overrides.js';
import type { ServiceConfig } from './schema.js';

const FILE: ServiceConfig = {
  build: { builder: 'railpack', buildCommand: 'bun run build' },
  deploy: { startCommand: 'bun run start', replicas: 2 },
  resources: { cpuCores: 1, memoryMb: 1024 },
  networking: { port: 3000, domains: ['api.example.com'] },
  env: { NODE_ENV: 'production', LOG_LEVEL: 'info' },
  secrets: ['DATABASE_URL'],
};

describe('ConfigFields', () => {
  it('lists every setting the file manages, one path per env key', () => {
    expect(ConfigFields.managedPaths(FILE)).toEqual([
      'build.builder',
      'build.buildCommand',
      'deploy.startCommand',
      'deploy.replicas',
      'resources.cpuCores',
      'resources.memoryMb',
      'networking.port',
      'networking.domains',
      'env.NODE_ENV',
      'env.LOG_LEVEL',
    ]);
  });

  it('reads and writes a path without mutating the input', () => {
    const next = ConfigFields.set(FILE, 'resources.memoryMb', 2048);
    expect(ConfigFields.get(next, 'resources.memoryMb')).toBe(2048);
    expect(FILE.resources?.memoryMb).toBe(1024);
  });

  it('creates the group when writing into a missing one', () => {
    const next = ConfigFields.set({}, 'deploy.autoRollback', false);
    expect(next.deploy?.autoRollback).toBe(false);
  });

  it('removes a value when writing undefined and drops empty groups', () => {
    const next = ConfigFields.set({ env: { A: '1' } }, 'env.A', undefined);
    expect(next.env).toBeUndefined();
  });

  it('merges a patch over a file, keeping what the patch leaves out', () => {
    const merged = ConfigFields.merge(FILE, { resources: { cpuCores: 2 }, networking: { domains: [] } });
    expect(merged.resources).toEqual({ cpuCores: 2, memoryMb: 1024 });
    expect(merged.networking).toEqual({ port: 3000, domains: [] });
    expect(merged.env).toEqual(FILE.env);
  });

  it('rejects unknown paths', () => {
    expect(() => ConfigFields.set(FILE, 'resources.gpu', 1)).toThrow(/Unknown/);
  });
});

describe('ConfigOverrides', () => {
  it('finds no override when the service matches the file', () => {
    expect(ConfigOverrides.diff(FILE, { ...FILE, deploy: { ...FILE.deploy, autoRollback: true } })).toEqual([]);
  });

  it('flags a managed setting changed in the panel', () => {
    const actual = ConfigFields.set(FILE, 'resources.memoryMb', 2048);
    expect(ConfigOverrides.diff(FILE, actual)).toEqual(['resources.memoryMb']);
  });

  it('flags an env value changed or removed in the panel', () => {
    let actual = ConfigFields.set(FILE, 'env.LOG_LEVEL', 'debug');
    actual = ConfigFields.set(actual, 'env.NODE_ENV', undefined);
    expect(ConfigOverrides.diff(FILE, actual).sort()).toEqual(['env.LOG_LEVEL', 'env.NODE_ENV']);
  });

  it('ignores settings the file does not manage', () => {
    const actual = ConfigFields.set(FILE, 'env.EXTRA', 'x');
    expect(ConfigOverrides.diff(FILE, actual)).toEqual([]);
  });

  it('compares lists by content', () => {
    const actual = ConfigFields.set(FILE, 'networking.domains', ['api.example.com']);
    expect(ConfigOverrides.diff(FILE, actual)).toEqual([]);
  });

  it('treats an empty list and a missing list as the same', () => {
    const file: ServiceConfig = { networking: { domains: [] }, deploy: { command: [] } };
    expect(ConfigOverrides.diff(file, {})).toEqual([]);
  });

  it('keeps overridden values and takes the rest from the new file', () => {
    const actual = ConfigFields.set(FILE, 'resources.memoryMb', 2048);
    const nextFile = ConfigFields.set(
      ConfigFields.set(FILE, 'resources.memoryMb', 512),
      'resources.cpuCores',
      2,
    );
    const effective = ConfigOverrides.effective(nextFile, actual, ['resources.memoryMb']);
    expect(effective.resources).toEqual({ cpuCores: 2, memoryMb: 2048 });
  });

  it('keeps an env override that deleted the variable', () => {
    const actual = ConfigFields.set(FILE, 'env.LOG_LEVEL', undefined);
    const effective = ConfigOverrides.effective(FILE, actual, ['env.LOG_LEVEL']);
    expect(effective.env).toEqual({ NODE_ENV: 'production' });
  });

  it('drops overrides whose setting left the file', () => {
    const nextFile = ConfigFields.set(FILE, 'resources.memoryMb', undefined);
    expect(ConfigOverrides.retained(nextFile, ['resources.memoryMb', 'env.LOG_LEVEL'])).toEqual(['env.LOG_LEVEL']);
  });

  it('lists env keys and domains the new file stopped managing', () => {
    const nextFile: ServiceConfig = { ...FILE, env: { NODE_ENV: 'production' }, networking: { port: 3000 } };
    expect(ConfigOverrides.removed(FILE, nextFile, [])).toEqual({ envKeys: ['LOG_LEVEL'], domains: ['api.example.com'] });
  });

  it('does not remove what an override keeps', () => {
    const nextFile: ServiceConfig = { ...FILE, env: { NODE_ENV: 'production' } };
    expect(ConfigOverrides.removed(FILE, nextFile, ['env.LOG_LEVEL']).envKeys).toEqual([]);
  });
});
