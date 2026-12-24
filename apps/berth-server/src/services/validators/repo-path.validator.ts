/**
 * A path inside the cloned repository: no `..`, backslash or control character.
 * The agent builds from these as root, so anything that climbs out of the clone
 * would hand the host's files to the build. A leading `/` means the repo root.
 */
export const REPO_PATH_PATTERN = /^(?!.*(?:^|\/)\.\.(?:\/|$))[^\\\x00-\x1f]*$/;

export const REPO_PATH_MESSAGE = '$property must be a path inside the repository, without ..';
