import { describe, expect, it } from 'vitest';
import { ConfigReferences } from './references.js';

describe('ConfigReferences', () => {
  it('finds every reference in a value', () => {
    expect(ConfigReferences.find('postgres://${{ db.USER }}:${{db.PASSWORD}}@${{ db.HOST }}')).toEqual([
      { service: 'db', variable: 'USER' },
      { service: 'db', variable: 'PASSWORD' },
      { service: 'db', variable: 'HOST' },
    ]);
  });

  it('returns nothing for plain values', () => {
    expect(ConfigReferences.find('production')).toEqual([]);
  });

  it('lists the services a config depends on', () => {
    expect(ConfigReferences.dependencies({ env: { A: '${{ db.URL }}', B: '${{ cache.HOST }}', C: '${{ db.PORT }}' } })).toEqual(['db', 'cache']);
  });
});
