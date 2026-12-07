import type { z } from 'zod';
import { CONFIG_MAX_BYTES } from './constants.js';
import type { ConfigIssue, ConfigParseResult, ConfigServiceEntry } from './interfaces.js';
import { ConfigReferences } from './references.js';
import { multiFileSchema, singleFileSchema, type ServiceConfig } from './schema.js';

/** Turns the text of a berth.json into validated services, or a list of errors. */
export class BerthConfigParser {
  static parse(text: string): ConfigParseResult {
    if (text.length > CONFIG_MAX_BYTES) {
      return BerthConfigParser.fail('', `The file is larger than ${CONFIG_MAX_BYTES / 1024} KB`);
    }
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch (error) {
      return BerthConfigParser.fail('', `The file is not valid JSON: ${(error as Error).message}`);
    }
    return BerthConfigParser.parseValue(value);
  }

  static parseValue(value: unknown): ConfigParseResult {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return BerthConfigParser.fail('', 'The file must contain a JSON object');
    }
    if ('services' in value) return BerthConfigParser.parseMulti(value);

    const result = singleFileSchema.safeParse(value);
    if (!result.success) return { ok: false, errors: BerthConfigParser.issues(result.error) };
    const { $schema: _schema, ...config } = result.data;
    return { ok: true, mode: 'single', services: [{ key: null, config }], warnings: [] };
  }

  private static parseMulti(value: object): ConfigParseResult {
    const result = multiFileSchema.safeParse(value);
    if (!result.success) return { ok: false, errors: BerthConfigParser.issues(result.error) };
    const services: ConfigServiceEntry[] = Object.entries(result.data.services).map(([key, config]) => ({
      key,
      config: config as ServiceConfig,
    }));
    return { ok: true, mode: 'multi', services, warnings: BerthConfigParser.referenceWarnings(services) };
  }

  /**
   * A reference to a service the file does not define may still be valid,
   * because it can name a service already on the server, so it only warns.
   */
  private static referenceWarnings(services: ConfigServiceEntry[]): ConfigIssue[] {
    const known = new Set(services.map((service) => service.key));
    return services.flatMap((service) =>
      Object.entries(service.config.env ?? {}).flatMap(([envKey, envValue]) =>
        ConfigReferences.find(envValue)
          .filter((reference) => !known.has(reference.service))
          .map((reference) => ({
            path: `services.${service.key}.env.${envKey}`,
            message: `References "${reference.service}", which this file does not define. It must already exist on the same server.`,
          })),
      ),
    );
  }

  private static issues(error: z.ZodError): ConfigIssue[] {
    return error.issues.map((issue) => ({
      path: issue.path.map(String).join('.'),
      message: issue.message,
    }));
  }

  private static fail(path: string, message: string): ConfigParseResult {
    return { ok: false, errors: [{ path, message }] };
  }
}
