import { describe, expect, it } from 'vitest';
import { ConfigStackRules } from '@/features/config/configStackRules';
import type { ConfigEntry } from '@/interfaces';

const MULTI: ConfigEntry[] = [
  { key: 'db', config: { template: 'postgres' }, dependencies: [] },
  { key: 'api', config: { secrets: ['TOKEN'] }, dependencies: ['db'] },
  { key: 'worker', config: { secrets: ['TOKEN'] }, dependencies: ['db'] },
];

describe('ConfigStackRules.services', () => {
  it('sends one keyless entry with the name, secrets and overrides for a single-service file', () => {
    const single: ConfigEntry[] = [{ key: null, config: { secrets: ['TOKEN'] }, dependencies: [] }];
    expect(
      ConfigStackRules.services(single, {
        name: ' web ',
        skipped: {},
        secrets: { '': { TOKEN: 's3cret', EXTRA: 'ignored' } },
        patch: { resources: { cpuCores: 2 } },
      }),
    ).toEqual([{ name: 'web', secrets: [{ key: 'TOKEN', value: 's3cret' }], overrides: { resources: { cpuCores: 2 } } }]);
  });

  it('sends every key of a multi-service file, marking the skipped ones', () => {
    expect(
      ConfigStackRules.services(MULTI, {
        skipped: { worker: true },
        secrets: { api: { TOKEN: 'a' }, worker: { TOKEN: 'w' } },
      }),
    ).toEqual([
      { key: 'db', skip: false, secrets: [] },
      { key: 'api', skip: false, secrets: [{ key: 'TOKEN', value: 'a' }] },
      { key: 'worker', skip: true, secrets: [] },
    ]);
  });
});

describe('ConfigStackRules.problem', () => {
  it('names the first service still missing a secret value', () => {
    expect(ConfigStackRules.problem(MULTI, { skipped: {}, secrets: { api: { TOKEN: 'a' } } })).toBe(
      'worker needs a value for TOKEN',
    );
  });

  it('ignores skipped services', () => {
    expect(ConfigStackRules.problem(MULTI, { skipped: { worker: true }, secrets: { api: { TOKEN: 'a' } } })).toBeNull();
  });

  it('refuses a stack where every service is skipped', () => {
    expect(ConfigStackRules.problem(MULTI, { skipped: { db: true, api: true, worker: true }, secrets: {} })).toBe(
      'Choose at least one service to deploy',
    );
  });

  it('warns when a deployed service uses variables from a skipped one', () => {
    expect(ConfigStackRules.dependencyWarnings(MULTI, { db: true, worker: true })).toEqual([
      'api uses variables from db, which is not deployed',
    ]);
  });
});
