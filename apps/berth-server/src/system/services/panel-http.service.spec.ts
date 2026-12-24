import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { PanelHttpService } from './panel-http.service';
import { PanelHttpRepository } from '../repositories/panel-http.repository';

vi.mock('node:dns/promises', () => ({ lookup: async (host: string) => [{ address: host === 'ui' ? '172.18.0.2' : '172.18.0.3' }] }));

describe('panel HTTP access', () => {
  const organization = { id: 'org', panelDomain: 'panel.example.com', panelHttpEnabled: true };
  const repository = {
    get: vi.fn(async () => ({ ...organization })),
    isStatusDomain: vi.fn(async (_orgId: string, domain: string) => domain === 'status.example.com'),
    getLocal: vi.fn(async () => ({ ...organization })),
    update: vi.fn(async (_id: string, enabled: boolean) => ({ ...organization, panelHttpEnabled: enabled })),
  };
  let service: PanelHttpService;
  beforeEach(() => {
    vi.clearAllMocks();
    organization.panelDomain = 'panel.example.com';
    organization.panelHttpEnabled = true;
    const config = new ConfigService({ masterKey: 'test-instance-secret', uiProxyHost: 'ui', edgeProxyHost: 'edge' });
    service = new PanelHttpService(repository as unknown as PanelHttpRepository, config);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('preserves HTTP access before setup and for existing installations', async () => {
    await expect(service.authorize('172.18.0.2', {})).resolves.toBeUndefined();
    repository.getLocal.mockResolvedValueOnce(null as never);
    await expect(service.authorize('172.18.0.2', {})).resolves.toBeUndefined();
  });
  it('denies direct HTTP including a forged HTTPS header', async () => {
    organization.panelHttpEnabled = false;
    await expect(service.authorize('172.18.0.2', {
      'x-berth-ui-peer': '203.0.113.8', 'x-berth-forwarded-proto': 'https', 'x-berth-forwarded-host': organization.panelDomain,
    })).rejects.toThrow('Panel requires HTTPS');
  });
  it('denies sibling containers forging the UI headers', async () => {
    await expect(service.authorize('172.18.0.9', { 'x-berth-ui-peer': '172.18.0.3' })).rejects.toThrow('Untrusted panel proxy');
  });
  it('allows the configured HTTPS domain only through the trusted edge', async () => {
    organization.panelHttpEnabled = false;
    const headers = { 'x-berth-ui-peer': '172.18.0.3', 'x-berth-forwarded-proto': 'https', 'x-berth-forwarded-host': organization.panelDomain };
    await expect(service.authorize('::ffff:172.18.0.2', headers)).resolves.toBeUndefined();
    await expect(service.authorize('172.18.0.2', { ...headers, 'x-berth-forwarded-host': 'other.example.com' })).rejects.toThrow('Panel requires HTTPS');
  });
  it('lets a status page domain through the trusted edge while HTTP is off', async () => {
    organization.panelHttpEnabled = false;
    const headers = { 'x-berth-ui-peer': '172.18.0.3', 'x-berth-forwarded-proto': 'https', 'x-berth-forwarded-host': 'status.example.com' };

    await expect(service.authorize('172.18.0.2', headers)).resolves.toBeUndefined();
  });
  it('fails closed when settings cannot be read', async () => {
    repository.getLocal.mockRejectedValueOnce(new Error('database offline'));
    await expect(service.authorize('172.18.0.2', {})).rejects.toThrow('database offline');
  });
  it('refuses disabling without a domain', async () => {
    organization.panelDomain = '';
    await expect(service.update('org', false)).rejects.toThrow('Configure a panel domain');
    expect(repository.update).not.toHaveBeenCalled();
  });
  it('keeps HTTP enabled when HTTPS cannot be verified', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('certificate invalid')));
    await expect(service.update('org', false)).rejects.toThrow('HTTPS could not be verified');
    expect(repository.update).not.toHaveBeenCalled();
  });
  it('rejects a different panel even if it returns HTTP 200', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ proof: 'different-instance' })));
    await expect(service.update('org', false)).rejects.toThrow('HTTPS could not be verified');
    expect(repository.update).not.toHaveBeenCalled();
  });
  it('rejects an oversized verification response without consuming it all', async () => {
    const cancelled = vi.fn();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new ReadableStream({
      start(controller) { controller.enqueue(new TextEncoder().encode('x'.repeat(2048))); },
      cancel: cancelled,
    }))));
    await expect(service.update('org', false)).rejects.toThrow('HTTPS could not be verified');
    expect(cancelled).toHaveBeenCalled();
    expect(repository.update).not.toHaveBeenCalled();
  });
  it('disables only after the configured HTTPS route proves this instance', async () => {
    const request = vi.fn(async (url: string) => {
      const target = new URL(url);
      expect(target.origin).toBe('https://panel.example.com');
      return Response.json(service.proof(target.searchParams.get('challenge')!));
    });
    vi.stubGlobal('fetch', request);
    await expect(service.update('org', false)).resolves.toEqual({ enabled: false, domain: organization.panelDomain });
    expect(repository.update).toHaveBeenCalledWith('org', false, organization.panelDomain);
    expect(request.mock.calls[0][0]).not.toContain('test-instance-secret');
  });
  it('can restore HTTP without a working HTTPS route', async () => {
    await expect(service.update('org', true)).resolves.toMatchObject({ enabled: true });
  });
  it('rejects malformed proof challenges', () => {
    expect(() => service.proof('unbounded-input')).toThrow('Invalid challenge');
  });
});
