import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Readable, Writable } from 'node:stream';
import type { RawData, WebSocket } from 'ws';

const TICKET_TTL_MS = 60_000;
const END = 'end';

type Ticket = { serverId: string; expires: NodeJS.Timeout; done: (error?: Error) => void } & (
  | { direction: 'fromAgent'; sink: Writable }
  | { direction: 'toAgent'; source: Readable }
);

/**
 * Passes a backup file between a browser request and an agent. Nothing is stored here: the bytes go
 * straight through, and only the agent the ticket names may connect for them, once.
 */
@Injectable()
export class TransferService {
  private readonly logger = new Logger(TransferService.name);
  private readonly tickets = new Map<string, Ticket>();

  /** The agent will push a file that is written into `sink`. */
  expectFromAgent(serverId: string, sink: Writable): { ticket: string; finished: Promise<void> } {
    return this.open({ serverId, direction: 'fromAgent', sink });
  }

  /** The agent will pull what `source` yields. */
  offerToAgent(serverId: string, source: Readable): { ticket: string; finished: Promise<void> } {
    return this.open({ serverId, direction: 'toAgent', source });
  }

  cancel(ticket: string, reason: string): void {
    this.take(ticket)?.done(new Error(reason));
  }

  accept(socket: WebSocket, serverId: string, ticket: string): void {
    const entry = this.tickets.get(ticket);
    if (!entry || entry.serverId !== serverId) {
      socket.close(1008, 'unknown transfer');
      return;
    }
    this.take(ticket);
    const fail = (error: Error) => {
      this.logger.warn(`transfer with ${serverId} failed: ${error.message}`);
      socket.terminate();
      entry.done(error);
    };
    socket.on('error', fail);
    if (entry.direction === 'fromAgent') this.drain(socket, entry.sink, entry.done, fail);
    else this.feed(socket, entry.source, entry.done, fail);
  }

  private drain(socket: WebSocket, sink: Writable, done: (error?: Error) => void, fail: (error: Error) => void): void {
    let complete = false;
    sink.on('error', fail);
    sink.on('close', () => {
      if (!complete) fail(new Error('the download was closed'));
    });
    socket.on('message', (data: RawData, isBinary: boolean) => {
      if (!isBinary) {
        if (data.toString() !== END) return;
        complete = true;
        sink.end();
        socket.close();
        done();
        return;
      }
      if (sink.write(data as Buffer)) return;
      socket.pause();
      sink.once('drain', () => socket.resume());
    });
    socket.on('close', () => {
      if (!complete) fail(new Error('the server stopped sending'));
    });
  }

  private feed(socket: WebSocket, source: Readable, done: (error?: Error) => void, fail: (error: Error) => void): void {
    let complete = false;
    source.on('error', fail);
    source.on('aborted', () => fail(new Error('the upload was cancelled')));
    source.on('data', (chunk: Buffer) => {
      source.pause();
      socket.send(chunk, { binary: true }, (error) => {
        if (error) return fail(error);
        source.resume();
      });
    });
    source.on('end', () => {
      socket.send(END, (error) => {
        if (error) return fail(error);
        complete = true;
        done();
      });
    });
    socket.on('close', () => {
      if (!complete) fail(new Error('the server closed the connection'));
    });
  }

  private open(
    target: { serverId: string } & ({ direction: 'fromAgent'; sink: Writable } | { direction: 'toAgent'; source: Readable }),
  ): { ticket: string; finished: Promise<void> } {
    const ticket = randomUUID();
    let done!: (error?: Error) => void;
    const finished = new Promise<void>((resolve, reject) => {
      done = (error) => (error ? reject(error) : resolve());
    });
    // Whoever cares awaits it; an abandoned transfer must not crash the process.
    finished.catch(() => undefined);
    const expires = setTimeout(() => this.cancel(ticket, 'the server never collected the file'), TICKET_TTL_MS);
    this.tickets.set(ticket, { ...target, done, expires });
    return { ticket, finished };
  }

  private take(ticket: string): Ticket | undefined {
    const entry = this.tickets.get(ticket);
    if (!entry) return undefined;
    clearTimeout(entry.expires);
    this.tickets.delete(ticket);
    return entry;
  }
}
