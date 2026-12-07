import type { ConfigStack } from '@prisma/client';
import type { ConfigMode } from '@berth/config';
import type { ConfigStackDto, ConfigStackSummaryDto, ConfigStackWithServices } from '../interfaces';

export class ConfigStackMapper {
  static toSummary(stack: ConfigStack): ConfigStackSummaryDto {
    return {
      id: stack.id,
      repo: stack.repo ?? undefined,
      branch: stack.branch ?? undefined,
      path: stack.path,
      mode: stack.mode as ConfigMode,
      lastSha: stack.lastSha ?? undefined,
      lastError: stack.lastError ?? undefined,
      lastAppliedAt: stack.lastAppliedAt?.toISOString(),
    };
  }

  static toDto(stack: ConfigStackWithServices): ConfigStackDto {
    return {
      ...ConfigStackMapper.toSummary(stack),
      services: stack.services.map((service) => ({
        id: service.id,
        name: service.name,
        key: service.configKey,
        overrides: service.configOverrides.length,
      })),
    };
  }
}
