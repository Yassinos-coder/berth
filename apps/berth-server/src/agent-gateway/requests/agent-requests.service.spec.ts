import { describe, expect, it, vi } from 'vitest';
import { AgentRequests } from './agent-requests.service';
import type { AgentRegistry } from '../registry/agent-registry.service';

function build(online = true, protocol = 3) {
  const send = vi.fn((_serverId: string, _message: { requestId?: string }) => true);
  const registry = { isOnline: () => online, protocolOf: () => protocol, send };
  return { requests: new AgentRequests(registry as unknown as AgentRegistry), send };
}

const command = { kind: 'delete', backupId: 'b1' } as const;

describe('AgentRequests', () => {
  it('resolves with the reply of the server that was asked, and no other', async () => {
    const { requests, send } = build();
    const answer = requests.request('server-a', command, 1_000);
    const requestId = send.mock.calls[0][1].requestId!;

    requests.settle('server-b', { type: 'AgentReply', requestId, ok: true, data: 'forged' });
    requests.settle('server-a', { type: 'AgentReply', requestId, ok: true, data: 'real' });

    await expect(answer).resolves.toBe('real');
  });

  it('turns a failure reply into an error with the agent message', async () => {
    const { requests, send } = build();
    const answer = requests.request('s', command, 1_000);
    requests.settle('s', { type: 'AgentReply', requestId: send.mock.calls[0][1].requestId!, ok: false, error: 'disk full' });

    await expect(answer).rejects.toThrow('disk full');
  });

  it('refuses offline servers and agents too old for backups', async () => {
    await expect(build(false).requests.request('s', command, 1_000)).rejects.toThrow('offline');
    await expect(build(true, 2).requests.request('s', command, 1_000)).rejects.toThrow('too old');
    expect(build(true, 2).requests.send('s', command)).toBe(false);
  });
});
