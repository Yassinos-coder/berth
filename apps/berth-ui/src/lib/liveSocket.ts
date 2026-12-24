import type { LogLine, MetricPoint } from '@/interfaces';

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
  | 'usage'
  | 'statusPages'
  | 'incidents';

export type LiveMessage =
  | { type: 'changed'; entities: LiveEntity[] }
  | { type: 'logs'; serviceId: string; lines: LogLine[] }
  | { type: 'logs-reset'; serviceId: string }
  | { type: 'metric'; serviceId: string; point: MetricPoint }
  | { type: 'watching'; serviceId: string }
  | { type: 'resync' };

interface LiveHandlers {
  message: (message: LiveMessage) => void;
  /** Called after every (re)connect, to fetch what was missed. */
  connected: () => void;
  /** The server ended the sign-in. */
  signedOut: () => void;
}

const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;

/** One socket per tab. Components only say which services they are watching. */
export class LiveSocket {
  private socket: WebSocket | null = null;
  private handlers: LiveHandlers | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private retryMs = FIRST_RETRY_MS;
  private readonly watched = new Map<string, number>();
  private readonly listeners = new Set<() => void>();
  private open = false;

  isConnected = (): boolean => this.open;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  start(handlers: LiveHandlers): () => void {
    this.handlers = handlers;
    this.connect();
    return () => this.stop();
  }

  watch(serviceId: string): () => void {
    const count = this.watched.get(serviceId) ?? 0;
    this.watched.set(serviceId, count + 1);
    if (count === 0) this.send('watch', serviceId);
    return () => {
      const remaining = (this.watched.get(serviceId) ?? 1) - 1;
      if (remaining > 0) {
        this.watched.set(serviceId, remaining);
        return;
      }
      this.watched.delete(serviceId);
      this.send('unwatch', serviceId);
    };
  }

  private connect(): void {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(`${protocol}//${window.location.host}/api/live`);
    this.socket = socket;
    socket.onopen = () => {
      this.retryMs = FIRST_RETRY_MS;
      this.setOpen(true);
      for (const serviceId of this.watched.keys()) this.send('watch', serviceId);
      this.handlers?.connected();
    };
    socket.onmessage = (event: MessageEvent<string>) => {
      try {
        this.handlers?.message(JSON.parse(event.data) as LiveMessage);
      } catch {
        // A frame this version does not understand changes nothing.
      }
    };
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.setOpen(false);
      if (event.code === 1008) this.handlers?.signedOut();
      const delay = this.retryMs + Math.random() * 500;
      this.retryMs = Math.min(this.retryMs * 2, MAX_RETRY_MS);
      this.retryTimer = setTimeout(() => this.connect(), delay);
    };
  }

  private stop(): void {
    clearTimeout(this.retryTimer);
    const socket = this.socket;
    this.socket = null;
    this.handlers = null;
    this.setOpen(false);
    socket?.close();
  }

  private send(type: 'watch' | 'unwatch', serviceId: string): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify({ type, serviceId }));
  }

  private setOpen(open: boolean): void {
    if (this.open === open) return;
    this.open = open;
    for (const listener of this.listeners) listener();
  }
}

export const liveSocket = new LiveSocket();
