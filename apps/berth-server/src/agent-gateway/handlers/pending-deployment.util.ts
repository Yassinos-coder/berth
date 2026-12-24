interface PendingRow {
  commitSha: string | null;
  status?: string;
}

/** Picks which unfinished deployment a reconcile report settles. */
export class PendingDeployment {
  /**
   * `pending` is newest first. Without a revision (an image service, or an agent
   * too old to report one) the newest row is settled, as before. With one, only
   * the row for that commit, or failing that a row that recorded no commit, is
   * settled; a report for a commit no row asked for settles nothing.
   */
  static pick<T extends PendingRow>(pending: T[], revision?: string): T | undefined {
    if (!revision) return pending[0];
    return (
      // A redeploy of the commit being built waits its turn behind that build.
      pending.find((row) => row.commitSha === revision && row.status === 'building') ??
      pending.find((row) => row.commitSha === revision) ??
      pending.find((row) => row.commitSha === null)
    );
  }
}
