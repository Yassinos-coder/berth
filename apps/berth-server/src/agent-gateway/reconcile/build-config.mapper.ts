import type { BuildConfig } from '@berth/protocol';

/** First agent protocol that can build with Railpack. */
const RAILPACK_AGENT_PROTOCOL = 2;

/** Variables a build may read: public web variables and Railpack's own settings. */
const BUILD_VARIABLE_PATTERN = /^(VITE|RAILPACK)_[A-Z0-9_]+$/;

export class BuildConfigMapper {
  static buildArgs(env: { key: string; value: string }[]): Record<string, string> | undefined {
    const entries = env
      .filter(({ key }) => BUILD_VARIABLE_PATTERN.test(key))
      .map(({ key, value }) => [key, value] as const);
    if (entries.length === 0) return undefined;
    return Object.fromEntries(entries);
  }

  static builder(
    stored: BuildConfig['builder'] | null,
    agentProtocol: number,
  ): BuildConfig['builder'] {
    if (!stored) return 'auto';
    if (stored === 'railpack' && agentProtocol < RAILPACK_AGENT_PROTOCOL) return 'auto';
    return stored;
  }
}
