import { BerthConfigParser, ConfigReferences } from '@berth/config';
import type { ConfigDetectionDto } from '../interfaces';

export class ConfigDetectionMapper {
  static notFound(path: string): ConfigDetectionDto {
    return { found: false, path, services: [], errors: [], warnings: [] };
  }

  static fromText(path: string, sha: string | undefined, text: string): ConfigDetectionDto {
    const parsed = BerthConfigParser.parse(text);
    if (!parsed.ok) {
      return { found: true, path, sha, text, services: [], errors: parsed.errors, warnings: [] };
    }
    return {
      found: true,
      path,
      sha,
      text,
      mode: parsed.mode,
      services: parsed.services.map((entry) => ({
        key: entry.key,
        config: entry.config,
        dependencies: ConfigReferences.dependencies(entry.config),
      })),
      errors: [],
      warnings: parsed.warnings,
    };
  }
}
