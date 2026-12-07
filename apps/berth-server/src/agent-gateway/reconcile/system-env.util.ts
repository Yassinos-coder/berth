/** Name of the variable that tells a git service which commit it is running, like Railway's RAILWAY_GIT_COMMIT_SHA. */
export const COMMIT_ENV_KEY = 'BERTH_GIT_COMMIT_SHA';

interface EnvEntry {
  key: string;
  value: string;
  isSecret: boolean;
}

/**
 * Variables Berth adds to a service's own. Apps use the commit to tag errors and logs with their release, and a
 * variable the user set under the same name always wins.
 */
export class SystemEnv {
  static withCommit<T extends EnvEntry>(env: T[], commitSha: string | null | undefined): T[] {
    if (!commitSha || env.some((item) => item.key === COMMIT_ENV_KEY)) return env;
    return [...env, { key: COMMIT_ENV_KEY, value: commitSha, isSecret: false } as T];
  }
}
