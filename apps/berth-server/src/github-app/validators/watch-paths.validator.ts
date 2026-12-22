/**
 * Decides whether a push should redeploy a service in a monorepo. A pattern is a path prefix (`apps/server/`), an
 * exact file (`package.json`) or a prefix with a trailing `**` (`packages/**`). A leading `./` and `/` are ignored.
 */
export class WatchPathsValidator {
  /** True when the service should redeploy for this push. No patterns means every push counts. */
  static shouldDeploy(patterns: readonly string[], changedFiles: readonly string[] | null): boolean {
    const wanted = patterns.map((pattern) => WatchPathsValidator.normalise(pattern)).filter(Boolean);
    if (wanted.length === 0) return true;
    // GitHub lists at most 20 commits and drops the file lists of a force push: when we cannot tell, deploy.
    if (changedFiles === null || changedFiles.length === 0) return true;
    return changedFiles.some((file) => wanted.some((pattern) => WatchPathsValidator.matches(pattern, WatchPathsValidator.normalise(file))));
  }

  /** Files touched by the commits of a GitHub push event, or null when the event cannot be trusted to list them all. */
  static changedFiles(body: { commits?: Array<{ added?: string[]; modified?: string[]; removed?: string[] }>; forced?: boolean; created?: boolean }): string[] | null {
    const commits = body.commits ?? [];
    if (body.forced || body.created || commits.length === 0 || commits.length >= 20) return null;
    return commits.flatMap((commit) => [...(commit.added ?? []), ...(commit.modified ?? []), ...(commit.removed ?? [])]);
  }

  private static matches(pattern: string, file: string): boolean {
    if (pattern.endsWith('**')) return file.startsWith(pattern.slice(0, -2));
    if (pattern.endsWith('/')) return file.startsWith(pattern);
    return file === pattern || file.startsWith(`${pattern}/`);
  }

  private static normalise(path: string): string {
    return path.trim().replace(/^\.?\//, '');
  }
}
