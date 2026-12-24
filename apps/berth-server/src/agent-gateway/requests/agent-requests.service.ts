import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { BACKUP_PROTOCOL_VERSION, type AgentToPanel, type BackupCommand } from '@berth/protocol';
import { AgentRegistry } from '../registry/agent-registry.service';

interface Pending {
  serverId: string;
  resolve: (data: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

type Reply = Extract<AgentToPanel, { type: 'AgentReply' }>;

/** Commands an agent answers, matched by request id. */
@Injectable()
export class AgentRequests {
  private readonly pending = new Map<string, Pending>();

  constructor(private readonly registry: AgentRegistry) {}

  /** Why this server cannot take backup commands right now, if it cannot. */
  unavailable(serverId: string): string | null {
    if (!this.registry.isOnline(serverId)) return 'The server is offline';
    if (this.registry.protocolOf(serverId) < BACKUP_PROTOCOL_VERSION) {
      return 'The agent on this server is too old for backups. Update it first.';
    }
    return null;
  }

  /** Sends a command without waiting for anything back. */
  send(serverId: string, command: BackupCommand): boolean {
    if (this.unavailable(serverId)) return false;
    return this.registry.send(serverId, { type: 'Backup', command });
  }

  request(serverId: string, command: BackupCommand, timeoutMs: number): Promise<unknown> {
    const problem = this.unavailable(serverId);
    if (problem) return Promise.reject(new ServiceUnavailableException(problem));
    const requestId = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new ServiceUnavailableException('The server did not answer in time'));
      }, timeoutMs);
      this.pending.set(requestId, { serverId, resolve, reject, timer });
      if (!this.registry.send(serverId, { type: 'Backup', requestId, command })) {
        this.settle(serverId, { type: 'AgentReply', requestId, ok: false, error: 'The server is offline' });
      }
    });
  }

  settle(serverId: string, reply: Reply): void {
    const pending = this.pending.get(reply.requestId);
    // Only the server that was asked may answer.
    if (!pending || pending.serverId !== serverId) return;
    this.pending.delete(reply.requestId);
    clearTimeout(pending.timer);
    if (reply.ok) pending.resolve(reply.data);
    else pending.reject(new BadRequestException(reply.error ?? 'The server could not do that'));
  }
}
