import { ProxyHostWithService } from '../repositories/proxy-host.repository';
import type { ProxyHostDto } from '../interfaces';

export class ProxyHostMapper {
  static toDto(host: ProxyHostWithService): ProxyHostDto {
    return {
      id: host.id,
      domain: host.domain,
      path: host.path,
      serviceId: host.serviceId,
      serviceName: host.service.name,
      targetPort: host.targetPort,
      ssl: host.ssl,
      forceHttps: host.forceHttps,
      // Names only: the values can be secrets, and the panel never needs them back.
      requestHeaderNames: Object.keys((host.requestHeaders as Record<string, string>) ?? {}),
      createdAt: host.createdAt.toISOString(),
    };
  }
}
