import { describe, expect, it } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { ConfigPathValidator } from './config-path.validator';

describe('ConfigPathValidator', () => {
  it('looks in the root directory first, then at the repo root', () => {
    expect(ConfigPathValidator.candidates('apps/api/')).toEqual(['apps/api/berth.json', 'berth.json']);
  });

  it('looks only at the repo root without a root directory', () => {
    expect(ConfigPathValidator.candidates(undefined)).toEqual(['berth.json']);
    expect(ConfigPathValidator.candidates('')).toEqual(['berth.json']);
  });

  it('accepts a path to a json file inside the repo', () => {
    expect(ConfigPathValidator.normalize('/deploy/berth.json')).toBe('deploy/berth.json');
  });

  it('refuses paths that climb out of the repo or are not json', () => {
    expect(() => ConfigPathValidator.normalize('../berth.json')).toThrow(BadRequestException);
    expect(() => ConfigPathValidator.normalize('berth.yaml')).toThrow(BadRequestException);
    expect(() => ConfigPathValidator.normalize('a\\b.json')).toThrow(BadRequestException);
  });
});
