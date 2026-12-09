import { spawn } from 'node:child_process';
import type { McpScope } from '@berth/mcp-core';

export interface DeviceStart {
  deviceSecret: string;
  userCode: string;
  verifyPath: string;
  expiresIn: number;
  interval: number;
}

export interface DeviceGrant {
  token: string;
  scope: McpScope;
}

type PollResponse =
  | { status: 'pending' }
  | { status: 'approved'; token: string; scope: McpScope }
  | { status: 'denied' | 'expired' };

const REQUEST_TIMEOUT_MS = 15_000;

/** Browser-approved login: the panel shows what is being granted and the user confirms it there. */
export class DeviceLogin {
  constructor(
    private readonly panelUrl: string,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  start(clientName: string, scope?: McpScope): Promise<DeviceStart> {
    return this.post<DeviceStart>('/connect/start', { client: clientName, ...(scope ? { scope } : {}) });
  }

  verifyUrl(start: DeviceStart): string {
    return `${this.panelUrl}${start.verifyPath}`;
  }

  async wait(start: DeviceStart): Promise<DeviceGrant> {
    const deadline = Date.now() + start.expiresIn * 1000;
    while (Date.now() < deadline) {
      await this.sleep(Math.max(1, start.interval) * 1000);
      const result = await this.post<PollResponse>('/connect/poll', { deviceSecret: start.deviceSecret });
      if (result.status === 'approved') return { token: result.token, scope: result.scope };
      if (result.status === 'denied') throw new Error('Login was denied in the panel.');
      if (result.status === 'expired') break;
    }
    throw new Error('Login timed out. Run `berth login` again.');
  }

  /** Best effort: the URL is always printed too, so SSH sessions still work. */
  static openBrowser(url: string): void {
    const [command, args] =
      process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', url.replace(/&/g, '^&')]]
        : process.platform === 'darwin'
          ? ['open', [url]]
          : ['xdg-open', [url]];
    try {
      spawn(command, args as string[], { stdio: 'ignore', detached: true }).on('error', () => undefined).unref();
    } catch {
      return;
    }
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    const response = await fetch(`${this.panelUrl}/api${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Berth-Client': 'cli' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }).catch((error: Error) => {
      throw new Error(`Could not reach ${this.panelUrl}: ${error.message}`);
    });
    if (!response.ok) throw new Error(`Panel refused the login request (${response.status}).`);
    return (await response.json()) as T;
  }
}
