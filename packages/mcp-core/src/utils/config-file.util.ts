import { BerthConfigParser, CONFIG_FILE_NAME, CONFIG_SCHEMA_URL } from '@berth/config';
import type { ServiceConfigStatus } from '../interfaces.js';

export interface ConfigValidationReport {
  ok: boolean;
  lines: string[];
}

function show(value: unknown): string {
  if (value === undefined) return 'not set';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** Local berth.json helpers for `berth init`, `berth validate` and `berth config`. */
export class ConfigFileUtil {
  static validate(text: string, name = CONFIG_FILE_NAME): ConfigValidationReport {
    const parsed = BerthConfigParser.parse(text);
    if (!parsed.ok) {
      return {
        ok: false,
        lines: [`${name} is invalid:`, ...parsed.errors.map((issue) => `  ${issue.path || '(file)'}: ${issue.message}`)],
      };
    }
    const keys = parsed.services.map((service) => service.key).filter((key): key is string => key !== null);
    const summary =
      parsed.mode === 'multi' ? `${keys.length} service${keys.length === 1 ? '' : 's'} (${keys.join(', ')})` : '1 service';
    return {
      ok: true,
      lines: [
        `${name} is valid: ${summary}.`,
        ...parsed.warnings.map((issue) => `warning: ${issue.path ? `${issue.path}: ` : ''}${issue.message}`),
      ],
    };
  }

  /** A minimal single-service file to start from. */
  static starter(): string {
    const body = {
      $schema: CONFIG_SCHEMA_URL,
      build: { builder: 'auto' },
      deploy: { strategy: 'rolling' },
      resources: { cpuCores: 1, memoryMb: 1024 },
      networking: { port: 3000 },
      env: { NODE_ENV: 'production' },
      secrets: [],
    };
    return `${JSON.stringify(body, null, 2)}\n`;
  }

  static statusLines(name: string, status: ServiceConfigStatus): string[] {
    if (!status.linked || !status.stack) {
      return [`${name} is not linked to a berth.json. Run \`berth init ${name}\` to export its settings.`];
    }
    const { stack } = status;
    const where = stack.repo ? `in ${stack.repo}@${stack.branch}` : '(pasted file)';
    const read = stack.lastSha ? ` (read at ${stack.lastSha.slice(0, 7)})` : '';
    const lines = [`${name} follows ${stack.path}${status.key ? ` as ${status.key}` : ''} ${where}${read}`];
    if (stack.lastError) lines.push(`Last error: ${stack.lastError}`);
    if (!status.inFile) lines.push('The file no longer declares this service.');
    if (status.overrides.length > 0) {
      lines.push('Overrides (Berth wins over the file until reverted):');
      for (const override of status.overrides) {
        lines.push(`  ${override.path}: ${show(override.fileValue)} -> ${show(override.currentValue)}`);
      }
    }
    if (status.missingSecrets.length > 0) lines.push(`Secrets with no value yet: ${status.missingSecrets.join(', ')}`);
    return lines;
  }
}
