import { setTimeout as delay } from 'node:timers/promises';

type Request = (url: string, init: RequestInit) => Promise<Response>;
type Target = { id: string; health: string };
type Options = { panel: string; token: string; targets: Target[]; tag: string; soakSeconds: number };
type Service = {
  id: string; serverId: string; state: string; activeDeployment?: string;
  source: { kind: string; image: string; tag: string };
};
type Deployment = { id: string; serviceId: string; trigger: string; status: string };

function https(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Expected HTTPS without embedded credentials');
  return url.href;
}

async function send(request: Request, url: string, init: RequestInit = {}) {
  const response = await request(https(url), { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response;
}

/** Run once per check from a separate machine. Fail the scheduler job even if notification succeeds. */
export async function monitor(panel: string, webhook: string, request: Request = fetch) {
  try {
    const response = await send(request, new URL('/api/branding', https(panel)).href);
    const data = await response.json();
    if (!data || !Object.hasOwn(data, 'pageTitle')) throw new Error('Unexpected panel response');
  } catch {
    await send(request, webhook, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Berth panel availability check failed' }) });
    throw new Error('Panel unavailable');
  }
}

/** Release an immutable registry tag sequentially. The caller must serialize releases. */
export async function release(options: Options, request: Request = fetch) {
  const { panel, token, targets, tag, soakSeconds } = options;
  const base = new URL(https(panel)).origin + '/api';
  const validTag = (value: string) => typeof value === 'string' && /^[\w][\w.-]{0,127}$/.test(value) && value !== 'latest';
  if (!token || !validTag(tag) || !Number.isSafeInteger(soakSeconds) || soakSeconds < 0) throw new Error('Invalid release settings');
  if (targets.length !== 3 || new Set(targets.map(t => https(t.health))).size !== 3
    || targets.some(t => !/^[\w-]+$/.test(t.id))) throw new Error('Expected three distinct origin checks');
  async function api<T>(path: string, method = 'GET', body?: object): Promise<T> {
    const response = await send(request, base + path, {
      method, headers: { Authorization: 'Bearer ' + token, 'X-Berth-Client': 'cli',
        ...(body && { 'Content-Type': 'application/json' }) },
      body: JSON.stringify(body),
    });
    return await response.json() as T;
  }
  const read = (id: string) => api<Service>('/services/' + id);
  const history = (id: string) => api<Deployment[]>('/deployments?serviceId=' + id);
  const original = await Promise.all(targets.map(t => read(t.id)));
  if (new Set(original.map(s => s.serverId)).size !== 3 || original.some((s, i) =>
    s.id !== targets[i].id || !s.serverId || s.state !== 'running' || s.activeDeployment ||
    s.source.kind !== 'image' || !s.source.image || s.source.image !== original[0].source.image ||
    !validTag(s.source.tag) || s.source.tag !== original[0].source.tag || s.source.tag === tag)) {
    throw new Error('Expected three idle, running hosts on one previous image tag');
  }
  const probe = async (target: Target) => {
    const response = await send(request, target.health);
    await response.body?.cancel();
  };
  await Promise.all(targets.map(probe));
  const touched: number[] = [];
  async function deploy(index: number, next: string, rollback: boolean) {
    const target = targets[index];
    const { id } = target;
    const current = await read(id);
    if (current.serverId !== original[index].serverId || current.source.image !== original[index].source.image ||
      current.source.tag !== (rollback ? tag : original[index].source.tag)) {
      if (rollback && current.source.tag === next && current.serverId === original[index].serverId
        && current.source.image === original[index].source.image) return;
      throw new Error('Concurrent change on ' + id);
    }
    const previous = new Set((await history(id)).map(d => d.id));
    if (!rollback) touched.push(index);
    await api('/services/' + id, 'PATCH', { tag: next });
    await api('/services/' + id + '/redeploy', 'POST');
    const deadline = Date.now() + 600000;
    for (;;) {
      const rows = (await history(id)).filter(d => !previous.has(d.id));
      const row = rows[0];
      if (rows.length !== 1 || row.serviceId !== id || row.trigger !== 'redeploy') throw new Error('Ambiguous deployment on ' + id);
      if (row.status === 'live') break;
      if (!['queued', 'building', 'deploying'].includes(row.status) || Date.now() >= deadline) throw new Error('Deployment failed or timed out on ' + id);
      await delay(2000);
    }
    const until = Date.now() + soakSeconds * 1000;
    for (;;) {
      await probe(target);
      if (Date.now() >= until) break;
      await delay(Math.min(5000, until - Date.now()));
    }
    const live = await read(id);
    if (live.source.tag !== next || live.state !== 'running' || live.activeDeployment) throw new Error('Unexpected state on ' + id);
    console.info(id + ' healthy on ' + next);
  }
  try {
    for (const index of targets.keys()) await deploy(index, tag, false);
  } catch (cause) {
    const failures = [];
    for (const index of touched.reverse()) {
      try { await deploy(index, original[index].source.tag, true); }
      catch { failures.push(targets[index].id); }
    }
    if (failures.length) throw new Error('Rollback needs intervention on ' + failures.join(', '));
    throw cause;
  }
}

if (import.meta.main) {
  const panel = process.env.BERTH_URL ?? '';
  if (process.argv[2] === 'monitor') await monitor(panel, process.env.BERTH_ALERT_URL ?? '');
  else if (process.argv[2] === 'release') await release({
    panel, token: process.env.BERTH_TOKEN ?? '', targets: JSON.parse(process.env.BERTH_TARGETS ?? '[]'),
    tag: process.argv[3], soakSeconds: Number(process.env.BERTH_SOAK_SECONDS ?? 60),
  });
  else throw new Error('Use monitor or release <tag>');
}
