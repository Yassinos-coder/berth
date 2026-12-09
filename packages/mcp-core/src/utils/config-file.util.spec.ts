import { describe, expect, it } from 'vitest';
import { BerthConfigParser } from '@berth/config';
import { ConfigFileUtil } from '@/utils/config-file.util';

describe('ConfigFileUtil.validate', () => {
  it('accepts a valid file and says how many services it declares', () => {
    const report = ConfigFileUtil.validate('{"services":{"db":{"template":"postgres"},"web":{"image":"nginx:1"}}}');
    expect(report.ok).toBe(true);
    expect(report.lines).toEqual(['berth.json is valid: 2 services (db, web).']);
  });

  it('lists every error with the setting it is about', () => {
    const report = ConfigFileUtil.validate('{"resources":{"memoryMb":1},"oops":true}');
    expect(report.ok).toBe(false);
    expect(report.lines[0]).toBe('berth.json is invalid:');
    expect(report.lines.some((line) => line.includes('resources.memoryMb'))).toBe(true);
  });

  it('reports broken JSON instead of throwing', () => {
    const report = ConfigFileUtil.validate('{ not json');
    expect(report.ok).toBe(false);
  });

  it('prints warnings, such as a reference to a service the file does not define', () => {
    const report = ConfigFileUtil.validate('{"services":{"web":{"env":{"DB":"${{ db.DATABASE_URL }}"}}}}');
    expect(report.ok).toBe(true);
    expect(report.lines.some((line) => line.startsWith('warning:'))).toBe(true);
  });
});

describe('ConfigFileUtil.starter', () => {
  it('is a valid single-service file with the schema link', () => {
    const text = ConfigFileUtil.starter();
    expect(JSON.parse(text).$schema).toMatch(/schema\/v1\.json$/);
    expect(BerthConfigParser.parse(text).ok).toBe(true);
  });
});

describe('ConfigFileUtil.statusLines', () => {
  it('describes overrides with the file value and the panel value', () => {
    expect(
      ConfigFileUtil.statusLines('web', {
        linked: true,
        stack: { id: 's1', path: 'berth.json', mode: 'single', repo: 'a/b', branch: 'main', lastSha: 'abcdef123' },
        inFile: true,
        overrides: [{ path: 'resources.cpuCores', fileValue: 1, currentValue: 2 }],
        missingSecrets: ['TOKEN'],
      }),
    ).toEqual([
      'web follows berth.json in a/b@main (read at abcdef1)',
      'Overrides (Berth wins over the file until reverted):',
      '  resources.cpuCores: 1 -> 2',
      'Secrets with no value yet: TOKEN',
    ]);
  });

  it('says plainly when a service is not linked', () => {
    expect(ConfigFileUtil.statusLines('web', { linked: false, inFile: true, overrides: [], missingSecrets: [] })).toEqual([
      'web is not linked to a berth.json. Run `berth init web` to export its settings.',
    ]);
  });
});
