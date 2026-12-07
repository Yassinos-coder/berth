import { describe, expect, it } from 'vitest';
import { BerthConfigParser } from './parser.js';

function parse(value: unknown) {
  return BerthConfigParser.parse(JSON.stringify(value));
}

describe('BerthConfigParser', () => {
  it('reads a single-service file as one entry with no key', () => {
    const result = parse({
      $schema: 'https://yassinos-coder.github.io/berth/schema/v1.json',
      build: { builder: 'railpack', buildCommand: 'bun run build' },
      deploy: { startCommand: 'bun run start', replicas: 2 },
      resources: { cpuCores: 1, memoryMb: 1024 },
      env: { NODE_ENV: 'production' },
      secrets: ['DATABASE_URL'],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mode).toBe('single');
    expect(result.services).toHaveLength(1);
    expect(result.services[0].key).toBeNull();
    expect(result.services[0].config.deploy?.replicas).toBe(2);
    expect(result.services[0].config).not.toHaveProperty('$schema');
  });

  it('reads a multi-service file keyed by service name', () => {
    const result = parse({
      services: {
        api: { build: { rootDirectory: 'apps/api' }, env: { DATABASE_URL: '${{ db.DATABASE_URL }}' } },
        db: { template: 'postgres' },
        cache: { image: 'redis:7' },
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mode).toBe('multi');
    expect(result.services.map((service) => service.key)).toEqual(['api', 'db', 'cache']);
    expect(result.warnings).toEqual([]);
  });

  it('accepts an empty object as a single service with defaults', () => {
    const result = parse({});
    expect(result.ok).toBe(true);
  });

  it('reports invalid JSON with a readable message', () => {
    const result = BerthConfigParser.parse('{ "build": ');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0].path).toBe('');
    expect(result.errors[0].message).toMatch(/not valid JSON/);
  });

  it('rejects a top level that is not an object', () => {
    const result = BerthConfigParser.parse('[1, 2]');
    expect(result.ok).toBe(false);
  });

  it('rejects unknown keys with their path', () => {
    const result = parse({ resources: { cpu: 2 } });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.map((error) => error.path)).toContain('resources');
    expect(result.errors[0].message).toMatch(/cpu/);
  });

  it('rejects out-of-range resources', () => {
    const result = parse({ resources: { memoryMb: 16, cpuCores: 0 } });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const paths = result.errors.map((error) => error.path);
    expect(paths).toContain('resources.memoryMb');
    expect(paths).toContain('resources.cpuCores');
  });

  it('rejects a volume path that is not absolute or is the root', () => {
    expect(parse({ volume: { path: 'data' } }).ok).toBe(false);
    expect(parse({ volume: { path: '/' } }).ok).toBe(false);
    expect(parse({ volume: { path: '/data' } }).ok).toBe(true);
  });

  it('rejects build paths that climb out of the repo', () => {
    const result = parse({ build: { rootDirectory: '../secrets' } });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0].path).toBe('build.rootDirectory');
  });

  it('rejects invalid env keys', () => {
    const result = parse({ env: { 'BAD-KEY': 'x' } });
    expect(result.ok).toBe(false);
  });

  it('rejects a variable listed both as env and as a secret', () => {
    const result = parse({ env: { TOKEN: 'abc' }, secrets: ['TOKEN'] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0].path).toBe('secrets');
  });

  it('rejects image and template on the same service', () => {
    const result = parse({ services: { db: { image: 'postgres:17', template: 'postgres' } } });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0].path).toBe('services.db');
  });

  it('rejects build settings on an image service', () => {
    const result = parse({ services: { cache: { image: 'redis:7', build: { buildCommand: 'x' } } } });
    expect(result.ok).toBe(false);
  });

  it('rejects a volume on a template service', () => {
    const result = parse({ services: { db: { template: 'postgres', volume: { path: '/data' } } } });
    expect(result.ok).toBe(false);
  });

  it('rejects invalid service keys and empty service maps', () => {
    expect(parse({ services: { 'bad name': {} } }).ok).toBe(false);
    expect(parse({ services: {} }).ok).toBe(false);
  });

  it('rejects mixing services with top-level settings', () => {
    const result = parse({ services: { api: {} }, resources: { cpuCores: 1 } });
    expect(result.ok).toBe(false);
  });

  it('accepts domains with an optional path and rejects invalid ones', () => {
    expect(parse({ networking: { domains: ['app.example.com', 'example.com/api'] } }).ok).toBe(true);
    expect(parse({ networking: { domains: ['not a domain'] } }).ok).toBe(false);
  });

  it('warns about references to services the file does not define', () => {
    const result = parse({
      services: {
        api: { env: { URL: '${{ db.DATABASE_URL }}', OTHER: '${{ legacy.HOST }}' } },
        db: { template: 'postgres' },
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].path).toBe('services.api.env.OTHER');
    expect(result.warnings[0].message).toMatch(/legacy/);
  });

  it('rejects a file over the size limit', () => {
    const result = BerthConfigParser.parse(`{"env":{"A":"${'x'.repeat(300_000)}"}}`);
    expect(result.ok).toBe(false);
  });
});
