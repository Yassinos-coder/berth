import { describe, expect, it } from 'vitest';
import { REPO_PATH_PATTERN } from './repo-path.validator';

describe('REPO_PATH_PATTERN', () => {
  it.each(['', 'apps/web', '/apps/web', 'Dockerfile', 'docker/..dev/Dockerfile'])('accepts %j', (path) => {
    expect(REPO_PATH_PATTERN.test(path)).toBe(true);
  });

  it.each(['..', '../x', 'a/../../etc', 'a/..', '..\\x', 'a\\..\\b', 'a\nb'])('rejects %j', (path) => {
    expect(REPO_PATH_PATTERN.test(path)).toBe(false);
  });
});
