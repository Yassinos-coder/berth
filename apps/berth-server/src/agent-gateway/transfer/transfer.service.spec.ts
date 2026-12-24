import { EventEmitter } from 'node:events';
import { PassThrough, Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import { TransferService } from './transfer.service';

class FakeSocket extends EventEmitter {
  sent: (Buffer | string)[] = [];
  close = vi.fn();
  terminate = vi.fn();
  pause = vi.fn();
  resume = vi.fn();
  send(data: Buffer | string, options: unknown, callback?: (error?: Error) => void): void {
    this.sent.push(data);
    const done = typeof options === 'function' ? (options as () => void) : callback;
    queueMicrotask(() => done?.());
  }
}

const socket = () => new FakeSocket() as unknown as WebSocket & FakeSocket;

describe('TransferService', () => {
  it('writes what the agent sends into the download', async () => {
    const service = new TransferService();
    const sink = new PassThrough();
    const chunks: Buffer[] = [];
    sink.on('data', (chunk: Buffer) => chunks.push(chunk));
    const { ticket, finished } = service.expectFromAgent('s1', sink);
    const ws = socket();

    service.accept(ws, 's1', ticket);
    ws.emit('message', Buffer.from('abc'), true);
    ws.emit('message', Buffer.from('end'), false);

    await finished;
    expect(Buffer.concat(chunks).toString()).toBe('abc');
  });

  it('refuses another server and a second use of the ticket', () => {
    const service = new TransferService();
    const { ticket } = service.expectFromAgent('s1', new PassThrough());

    const other = socket();
    service.accept(other, 's2', ticket);
    expect(other.close).toHaveBeenCalledWith(1008, 'unknown transfer');

    service.accept(socket(), 's1', ticket);
    const again = socket();
    service.accept(again, 's1', ticket);
    expect(again.close).toHaveBeenCalledWith(1008, 'unknown transfer');
  });

  it('sends an upload to the agent and then says it is complete', async () => {
    const service = new TransferService();
    const { ticket, finished } = service.offerToAgent('s1', Readable.from([Buffer.from('one'), Buffer.from('two')]));
    const ws = socket();

    service.accept(ws, 's1', ticket);
    await finished;

    expect(ws.sent.map(String)).toEqual(['one', 'two', 'end']);
  });

  it('reports a connection that drops half way', async () => {
    const service = new TransferService();
    const { ticket, finished } = service.expectFromAgent('s1', new PassThrough());
    const ws = socket();
    service.accept(ws, 's1', ticket);
    ws.emit('close');

    await expect(finished).rejects.toThrow('stopped sending');
  });
});
