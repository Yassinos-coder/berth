import type { LiveEntity } from '../interfaces';

const ENTITIES: Record<string, LiveEntity> = {
  Service: 'services',
  Server: 'servers',
  Deployment: 'deployments',
  Backup: 'backups',
  BackupKey: 'backups',
  BackupDestination: 'backups',
  BackupPolicy: 'backups',
  ProxyHost: 'proxyHosts',
  Environment: 'environments',
  Activity: 'activity',
  User: 'team',
  ConfigStack: 'config',
  AdvisorFinding: 'advisor',
  AdvisorRun: 'advisor',
  StatusPage: 'statusPages',
  StatusIncident: 'incidents',
};

export class LiveChangeValidator {
  static parse(payload: string): { table: string; orgId: string } | null {
    try {
      const { t, o } = JSON.parse(payload) as { t?: unknown; o?: unknown };
      return typeof t === 'string' && typeof o === 'string' ? { table: t, orgId: o } : null;
    } catch {
      return null;
    }
  }

  static entity(table: string): LiveEntity | undefined {
    return Object.hasOwn(ENTITIES, table) ? ENTITIES[table] : undefined;
  }
}
