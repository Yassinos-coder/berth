import { BadRequestException } from '@nestjs/common';
import { serviceSchema, type ServiceConfig } from '@berth/config';

export class ConfigPatchValidator {
  /** Settings edited before the first deploy must pass the same schema as the file. */
  static parse(patch: Record<string, unknown>, serviceName: string): ServiceConfig {
    const result = serviceSchema.safeParse(patch);
    if (result.success) return result.data;
    throw new BadRequestException({
      message: `${serviceName}: the changed settings are invalid`,
      errors: result.error.issues.map((issue) => ({ path: issue.path.map(String).join('.'), message: issue.message })),
    });
  }
}
