import type { LiveClientMessage } from '../interfaces';

const SERVICE_ID = /^[A-Za-z0-9_-]{1,40}$/;

export class ClientMessageValidator {
  static parse(raw: string): LiveClientMessage | null {
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
    if (typeof value !== 'object' || value === null) return null;
    const { type, serviceId } = value as Record<string, unknown>;
    if (type !== 'watch' && type !== 'unwatch') return null;
    if (typeof serviceId !== 'string' || !SERVICE_ID.test(serviceId)) return null;
    return { type, serviceId };
  }
}
