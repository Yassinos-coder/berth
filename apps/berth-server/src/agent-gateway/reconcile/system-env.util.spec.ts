import { describe, expect, it } from 'vitest';
import { COMMIT_ENV_KEY, SystemEnv } from './system-env.util';

const sha = 'c'.repeat(40);
const own = { key: 'PORT', value: '8080', isSecret: false };

describe('SystemEnv.withCommit', () => {
  it('tells a git service which commit it runs', () => {
    expect(SystemEnv.withCommit([own], sha)).toEqual([own, { key: COMMIT_ENV_KEY, value: sha, isSecret: false }]);
  });

  it('adds nothing when no commit is known', () => {
    expect(SystemEnv.withCommit([own], null)).toEqual([own]);
  });

  it('keeps a value the user set under the same name', () => {
    const mine = { key: COMMIT_ENV_KEY, value: 'pinned', isSecret: false };
    expect(SystemEnv.withCommit([mine], sha)).toEqual([mine]);
  });
});
