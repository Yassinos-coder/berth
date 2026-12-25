import { test } from 'node:test';
import assert from 'node:assert/strict';
import { release, monitor } from './fleet.mts';

const targets = ['a', 'b', 'c'].map(id => ({ id, health: 'https://' + id + '.example.org/ready' }));
const panel = 'https://panel.example.org';
for (const failure of ['none', 'failed', 'health', 'lost response', 'duplicate host']) {
  test('three-host release with ' + failure, async () => {
    const changes: string[] = [];
    const tags: Record<string, string> = { a: 'old', b: 'old', c: 'old' };
    const deployments: Record<string, unknown[]> = { a: [], b: [], c: [] };
    const request = async (url: string, init: RequestInit) => {
      const { pathname, searchParams } = new URL(url);
      const id = searchParams.get('serviceId') ?? pathname.split('/')[3];
      if (!url.startsWith(panel)) {
        assert.equal(new Headers(init.headers).has('authorization'), false);
        return new Response('', { status: failure === 'health' && url.includes('b.example') && tags.b === 'new' ? 503 : 200 });
      }
      assert.equal(new Headers(init.headers).get('authorization'), 'Bearer test');
      if (pathname.endsWith('/deployments')) return Response.json(deployments[id]);
      if (init.method === 'PATCH') {
        tags[id] = JSON.parse(String(init.body)).tag;
        changes.push(id + ':' + tags[id]);
        if (id === 'b' && tags.b === 'new' && failure === 'lost response') throw new Error('disconnect');
      }
      if (init.method === 'POST') {
        assert.ok(pathname.endsWith('/redeploy'));
        deployments[id].unshift({ id: String(changes.length), serviceId: id, trigger: 'redeploy',
          status: id === 'b' && tags.b === 'new' && failure === 'failed' ? 'failed' : 'live' });
        return Response.json({ ok: true });
      }
      return Response.json({ id, serverId: failure === 'duplicate host' ? 'one' : id, state: 'running',
        source: { kind: 'image', image: 'registry/app', tag: tags[id] } });
    };
    const run = release({panel, token: 'test', targets, tag: 'new', soakSeconds: 0}, request);
    if (failure === 'none') await run;
    else await assert.rejects(run);
    assert.deepEqual(changes, failure === 'none' ? ['a:new','b:new','c:new']
      : failure === 'duplicate host' ? [] : ['a:new','b:new','b:old','a:old']);
  });
}

test('an independent monitor reports an unavailable panel', async () => {
  const calls: string[] = [];
  await assert.rejects(monitor(panel, 'https://alerts.example.org/event', async url => {
    calls.push(url);
    return new Response('', {status: calls.length === 1 ? 503 : 200});
  }));
  assert.deepEqual(calls, [panel + '/api/branding', 'https://alerts.example.org/event']);
});
