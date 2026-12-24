import { describe, expect, it, vi } from 'vitest';
import { GithubAppService } from './github-app.service';

function service(panelDomain: string | null) {
  const config = { get: vi.fn((key: string) => (key === 'corsOrigin' ? 'http://203.0.113.7:3000/' : 'test-secret')) };
  const apps = { panelDomain: vi.fn().mockResolvedValue(panelDomain) };
  return new GithubAppService(config as never, {} as never, apps as never, {} as never);
}

describe('GithubAppService.buildManifest', () => {
  it('uses the panel domain over the address the panel was installed with', async () => {
    const { manifest } = await service('panel.example.com').buildManifest('user-1', 'org-1');
    expect(manifest.url).toBe('https://panel.example.com');
    expect(manifest.hook_attributes).toMatchObject({ url: 'https://panel.example.com/api/webhooks/github' });
    expect(manifest.setup_url).toBe('https://panel.example.com/api/github/callback');
    expect(JSON.stringify(manifest)).not.toContain('203.0.113.7');
  });

  it('falls back to the install address while no domain is set', async () => {
    const { manifest } = await service(null).buildManifest('user-1', 'org-1');
    expect(manifest.url).toBe('http://203.0.113.7:3000');
  });
});

describe('GithubAppService.cloneUrl', () => {
  // The token ends up on the build server, so it must open this repository only, read-only.
  it('asks GitHub for a token limited to the repository', async () => {
    const config = { get: vi.fn() };
    const installations = { findByOrg: vi.fn().mockResolvedValue({ installationId: 7 }) };
    const github = new GithubAppService(config as never, installations as never, {} as never, {} as never);
    const request = vi.fn().mockResolvedValue({ token: 'tkn', expires_at: new Date(Date.now() + 3_600_000).toISOString() });
    Object.assign(github, { appRequest: request });

    await expect(github.cloneUrl('org-1', 'acme/shop')).resolves.toBe('https://x-access-token:tkn@github.com/acme/shop.git');
    expect(request).toHaveBeenCalledWith('/app/installations/7/access_tokens', 'POST', {
      repositories: ['shop'],
      permissions: { contents: 'read' },
    });
  });

  it('clones without a token when the repository is outside the installation', async () => {
    const installations = { findByOrg: vi.fn().mockResolvedValue({ installationId: 7 }) };
    const github = new GithubAppService({ get: vi.fn() } as never, installations as never, {} as never, {} as never);
    Object.assign(github, { appRequest: vi.fn().mockRejectedValue(new Error('GitHub API 422')) });

    await expect(github.cloneUrl('org-1', 'other/public')).resolves.toBe('https://github.com/other/public.git');
  });
});
