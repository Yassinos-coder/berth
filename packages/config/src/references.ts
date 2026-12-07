import { REFERENCE_PATTERN } from './constants.js';
import type { ConfigReference } from './interfaces.js';
import type { ServiceConfig } from './schema.js';

/** Reads `${{ service.VARIABLE }}` references out of env values. */
export class ConfigReferences {
  static find(value: string): ConfigReference[] {
    return [...value.matchAll(REFERENCE_PATTERN)].map((match) => ({
      service: match[1],
      variable: match[2],
    }));
  }

  /** Services this config references, in first-seen order. */
  static dependencies(config: ServiceConfig): string[] {
    const names = Object.values(config.env ?? {}).flatMap((value) =>
      ConfigReferences.find(value).map((reference) => reference.service),
    );
    return [...new Set(names)];
  }
}
