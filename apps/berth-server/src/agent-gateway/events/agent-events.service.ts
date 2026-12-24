import { Injectable, Logger } from '@nestjs/common';
import type { AgentToPanel } from '@berth/protocol';

export type BackupMessage = Extract<AgentToPanel, { type: 'BackupRecords' | 'BackupRemoved' }>;
type ReconciledHandler = (serverId: string) => Promise<void>;
type BackupHandler = (serverId: string, message: BackupMessage) => Promise<void>;

/** Lets feature modules react to agents without the gateway depending on them. */
@Injectable()
export class AgentEvents {
  private readonly logger = new Logger(AgentEvents.name);
  private reconciledHandler?: ReconciledHandler;
  private backupHandler?: BackupHandler;
  private queue: Promise<unknown> = Promise.resolve();

  onReconciled(handler: ReconciledHandler): void {
    this.reconciledHandler = handler;
  }

  onBackup(handler: BackupHandler): void {
    this.backupHandler = handler;
  }

  reconciled(serverId: string): void {
    void this.reconciledHandler?.(serverId).catch((error) => this.logger.error(`after reconcile of ${serverId}`, error));
  }

  /** In arrival order: a record's "running" must never overwrite its "done". */
  backup(serverId: string, message: BackupMessage): Promise<void> {
    const handled = this.queue.then(() => this.backupHandler?.(serverId, message));
    this.queue = handled.catch((error) => this.logger.error(`backup report from ${serverId}`, error));
    return this.queue.then(() => undefined);
  }
}
