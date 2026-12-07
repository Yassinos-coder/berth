import { describe, expect, it } from 'vitest';
import { ConfigExporter } from './exporter.js';
import { BerthConfigParser } from './parser.js';
import { CONFIG_SCHEMA_URL } from './constants.js';

describe('ConfigExporter', () => {
  it('writes a single-service file with $schema first and empty groups pruned', () => {
    const text = ConfigExporter.toText({
      mode: 'single',
      services: [{ key: null, config: { resources: { cpuCores: 1, memoryMb: 512 }, env: {}, build: {} } }],
    });
    const parsed = JSON.parse(text);
    expect(Object.keys(parsed)[0]).toBe('$schema');
    expect(parsed.$schema).toBe(CONFIG_SCHEMA_URL);
    expect(parsed).not.toHaveProperty('env');
    expect(parsed).not.toHaveProperty('build');
    expect(text.endsWith('\n')).toBe(true);
  });

  it('writes a multi-service file that parses back to the same services', () => {
    const services = [
      { key: 'api', config: { deploy: { replicas: 2 }, env: { DB: '${{ db.DATABASE_URL }}' } } },
      { key: 'db', config: { template: 'postgres' } },
    ];
    const text = ConfigExporter.toText({ mode: 'multi', services });
    const result = BerthConfigParser.parse(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.services).toEqual(services);
  });

  it('orders keys the same way every time so diffs stay small', () => {
    const a = ConfigExporter.toText({ mode: 'single', services: [{ key: null, config: { env: { B: '2', A: '1' }, deploy: { replicas: 1 } } }] });
    const b = ConfigExporter.toText({ mode: 'single', services: [{ key: null, config: { deploy: { replicas: 1 }, env: { A: '1', B: '2' } } }] });
    expect(a).toBe(b);
  });
});
