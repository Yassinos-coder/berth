import { describe, expect, it } from 'vitest';
import { WatchPathsValidator } from './watch-paths.validator';

describe('WatchPathsValidator', () => {
  it('deploys on every push when no paths are set', () => expect(WatchPathsValidator.shouldDeploy([], ['README.md'])).toBe(true));
  it('deploys when a changed file is under a watched prefix', () => expect(WatchPathsValidator.shouldDeploy(['apps/server/'], ['apps/server/src/main.ts'])).toBe(true));
  it('skips a push that touches only other folders', () => expect(WatchPathsValidator.shouldDeploy(['apps/server/', 'packages/'], ['apps/web/src/a.ts', 'docs/x.md'])).toBe(false));
  it('matches a trailing ** and an exact file', () => {
    expect(WatchPathsValidator.shouldDeploy(['packages/**'], ['packages/db/x.ts'])).toBe(true);
    expect(WatchPathsValidator.shouldDeploy(['bun.lock'], ['bun.lock'])).toBe(true);
    expect(WatchPathsValidator.shouldDeploy(['bun.lock'], ['bun.lock.bak'])).toBe(false);
  });
  it('does not treat apps/server as a prefix of apps/server-other', () => expect(WatchPathsValidator.shouldDeploy(['apps/server'], ['apps/server-other/a.ts'])).toBe(false));
  it('deploys when the file list is unknown, so a force push never goes unbuilt', () => {
    expect(WatchPathsValidator.shouldDeploy(['apps/server/'], null)).toBe(true);
    expect(WatchPathsValidator.changedFiles({ forced: true, commits: [{ modified: ['a'] }] })).toBeNull();
    expect(WatchPathsValidator.changedFiles({ commits: [] })).toBeNull();
  });
  it('collects added, modified and removed files', () => expect(WatchPathsValidator.changedFiles({ commits: [{ added: ['a'], modified: ['b'] }, { removed: ['c'] }] })).toEqual(['a', 'b', 'c']));
});
