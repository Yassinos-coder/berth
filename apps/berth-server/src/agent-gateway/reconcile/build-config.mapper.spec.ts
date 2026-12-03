import { describe, expect, it } from 'vitest';
import { BuildConfigMapper } from './build-config.mapper';

describe('BuildConfigMapper', () => {
  it('sends public and Railpack variables to the build, and nothing else', () => {
    const args = BuildConfigMapper.buildArgs([
      { key: 'VITE_API_URL', value: 'https://api.example.test' },
      { key: 'RAILPACK_NODE_VERSION', value: '26' },
      { key: 'DATABASE_URL', value: 'postgres://secret' },
    ]);

    expect(args).toEqual({
      VITE_API_URL: 'https://api.example.test',
      RAILPACK_NODE_VERSION: '26',
    });
  });

  it('omits build arguments when there are none', () => {
    expect(BuildConfigMapper.buildArgs([{ key: 'PORT', value: '3000' }])).toBeUndefined();
  });

  it('sends the chosen builder to an agent that understands it', () => {
    expect(BuildConfigMapper.builder('railpack', 2)).toBe('railpack');
    expect(BuildConfigMapper.builder(null, 2)).toBe('auto');
  });

  // An older agent cannot parse `railpack` and would drop the whole reconcile.
  it('sends auto instead of railpack to an agent that predates it', () => {
    expect(BuildConfigMapper.builder('railpack', 1)).toBe('auto');
    expect(BuildConfigMapper.builder('nixpacks', 1)).toBe('nixpacks');
    expect(BuildConfigMapper.builder('dockerfile', 1)).toBe('dockerfile');
  });
});
