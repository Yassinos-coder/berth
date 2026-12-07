import { describe, expect, it } from 'vitest';
import type { ServiceConfig } from '@berth/config';
import { ConfigDraftRules, type ConfigDraftForm } from '@/features/config/configDraftRules';
import type { ConfigDetection } from '@/interfaces';

const DEFAULTS: ConfigDraftForm = {
  cpuCores: 1,
  memoryMb: 1024,
  storageEnabled: false,
  diskGb: 5,
  volumePath: '',
  domain: '',
  dockerfilePath: '',
};

const FILE: ServiceConfig = {
  build: { dockerfilePath: 'Dockerfile.prod' },
  resources: { cpuCores: 2, memoryMb: 2048, diskGb: 10 },
  networking: { port: 3000, domains: ['app.example.com', 'www.example.com'] },
  volume: { path: '/data' },
  secrets: ['API_KEY', 'DATABASE_URL'],
};

describe('ConfigDraftRules.prefill', () => {
  it('fills the form from the file', () => {
    expect(ConfigDraftRules.prefill(FILE, DEFAULTS)).toEqual({
      cpuCores: 2,
      memoryMb: 2048,
      storageEnabled: true,
      diskGb: 10,
      volumePath: '/data',
      domain: 'app.example.com',
      dockerfilePath: 'Dockerfile.prod',
    });
  });

  it('keeps the defaults for settings the file leaves out', () => {
    expect(ConfigDraftRules.prefill({}, DEFAULTS)).toEqual(DEFAULTS);
  });
});

describe('ConfigDraftRules.changes', () => {
  it('reports nothing when the form still matches the file', () => {
    const form = ConfigDraftRules.prefill(FILE, DEFAULTS);
    expect(ConfigDraftRules.changes(FILE, form, DEFAULTS)).toEqual([]);
  });

  it('lists each setting the form changed, with the file value and the new one', () => {
    const form = { ...ConfigDraftRules.prefill(FILE, DEFAULTS), cpuCores: 4, domain: 'api.example.com' };
    expect(ConfigDraftRules.changes(FILE, form, DEFAULTS)).toEqual([
      { path: 'resources.cpuCores', label: 'CPU cores', fileValue: '2', formValue: '4', blocked: false },
      {
        path: 'networking.domains',
        label: 'Domains',
        fileValue: 'app.example.com, www.example.com',
        formValue: 'api.example.com, www.example.com',
        blocked: false,
      },
    ]);
  });

  it('counts a change from a default as a change when the file is silent', () => {
    const form = { ...DEFAULTS, memoryMb: 512 };
    expect(ConfigDraftRules.changes({}, form, DEFAULTS).map((change) => change.path)).toEqual(['resources.memoryMb']);
  });

  it('blocks removing a setting the file declares, since an override cannot delete it', () => {
    const form = { ...ConfigDraftRules.prefill(FILE, DEFAULTS), storageEnabled: false };
    const blocked = ConfigDraftRules.changes(FILE, form, DEFAULTS).filter((change) => change.blocked);
    expect(blocked.map((change) => change.path)).toEqual(['resources.diskGb', 'volume.path']);
  });

  it('allows clearing the only domain, since an empty list is a valid value', () => {
    const file: ServiceConfig = { networking: { domains: ['app.example.com'] } };
    const form = { ...ConfigDraftRules.prefill(file, DEFAULTS), domain: '' };
    expect(ConfigDraftRules.changes(file, form, DEFAULTS)).toEqual([
      { path: 'networking.domains', label: 'Domains', fileValue: 'app.example.com', formValue: 'none', blocked: false },
    ]);
  });
});

describe('ConfigDraftRules.patch', () => {
  it('is undefined when nothing changed', () => {
    expect(ConfigDraftRules.patch(FILE, ConfigDraftRules.prefill(FILE, DEFAULTS), DEFAULTS)).toBeUndefined();
  });

  it('carries only the changed settings, in berth.json shape', () => {
    const form = { ...ConfigDraftRules.prefill(FILE, DEFAULTS), memoryMb: 4096, domain: '' };
    expect(ConfigDraftRules.patch(FILE, form, DEFAULTS)).toEqual({
      resources: { memoryMb: 4096 },
      networking: { domains: ['www.example.com'] },
    });
  });

  it('switches the builder to dockerfile when a Dockerfile is picked', () => {
    const form = { ...DEFAULTS, dockerfilePath: 'Dockerfile' };
    expect(ConfigDraftRules.patch({}, form, DEFAULTS)).toEqual({
      build: { builder: 'dockerfile', dockerfilePath: 'Dockerfile' },
    });
  });
});

describe('ConfigDraftRules.missingSecrets', () => {
  it('names the declared secrets that have no value yet', () => {
    expect(ConfigDraftRules.missingSecrets(FILE, { API_KEY: 'x', DATABASE_URL: '  ' })).toEqual(['DATABASE_URL']);
  });
});

describe('ConfigDraftRules.updatedText', () => {
  const detection: ConfigDetection = {
    found: true,
    path: 'berth.json',
    mode: 'multi',
    services: [
      { key: 'web', config: { resources: { cpuCores: 1 } }, dependencies: [] },
      { key: 'db', config: { template: 'postgres' }, dependencies: [] },
    ],
    errors: [],
    warnings: [],
  };

  it('writes the file back with the patch applied to one service', () => {
    const text = ConfigDraftRules.updatedText(detection, { web: { resources: { cpuCores: 2 } } });
    expect(JSON.parse(text).services).toEqual({
      web: { resources: { cpuCores: 2 } },
      db: { template: 'postgres' },
    });
  });

  it('writes a single-service file without a services map', () => {
    const single: ConfigDetection = { ...detection, mode: 'single', services: [{ key: null, config: {}, dependencies: [] }] };
    const text = ConfigDraftRules.updatedText(single, { '': { resources: { memoryMb: 512 } } });
    expect(JSON.parse(text)).toMatchObject({ resources: { memoryMb: 512 } });
    expect(JSON.parse(text).services).toBeUndefined();
  });
});
