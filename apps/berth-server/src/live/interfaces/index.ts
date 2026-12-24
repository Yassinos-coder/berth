import type { Role } from '@prisma/client';
import type { LogLine, MetricPoint } from '../../services/interfaces';

export interface SocketIdentity {
  userId: string;
  orgId: string;
  sessionId: string;
  role: Role;
  /** Epoch milliseconds after which the sign-in token is no longer valid. */
  expiresAt: number;
  /** Set when the CLI signed in with an API token instead of a session. */
  apiToken?: string;
}

export type LiveEntity =
  | 'services'
  | 'servers'
  | 'deployments'
  | 'backups'
  | 'proxyHosts'
  | 'environments'
  | 'activity'
  | 'team'
  | 'config'
  | 'advisor'
  | 'statusPages'
  | 'incidents'
  | 'usage';

export type LiveServerMessage =
  | { type: 'changed'; entities: LiveEntity[] }
  | { type: 'logs'; serviceId: string; lines: LogLine[] }
  | { type: 'logs-reset'; serviceId: string }
  | { type: 'metric'; serviceId: string; point: MetricPoint }
  /** The subscription is active: anything fetched from now on is complete. */
  | { type: 'watching'; serviceId: string }
  /** Messages were dropped or the change feed restarted; refetch everything. */
  | { type: 'resync' };

export type LiveClientMessage = { type: 'watch' | 'unwatch'; serviceId: string };

export interface LiveSocketLike {
  readonly bufferedAmount: number;
  send(data: string): void;
  terminate(): void;
}

export interface LiveClient {
  socket: LiveSocketLike;
  identity: SocketIdentity;
  watched: Set<string>;
  lagging: boolean;
}
