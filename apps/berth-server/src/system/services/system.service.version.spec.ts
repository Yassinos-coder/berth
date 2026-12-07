import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { SystemService } from './system.service';

describe('SystemService version', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reports the workspace root version, not the app package version', async () => {
    const root = mkdtempSync(join(tmpdir(), 'berth-version-'));
    const app = join(root, 'apps', 'berth-server');
    mkdirSync(app, { recursive: true });
    writeFileSync(join(root, 'package.json'), JSON.stringify({ version: '0.22.4', workspaces: ['apps/*'] }));
    writeFileSync(join(app, 'package.json'), JSON.stringify({ version: '0.21.1' }));
    vi.spyOn(process, 'cwd').mockReturnValue(app);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

    const service = new SystemService({} as never, {} as never);

    await expect(service.getVersion()).resolves.toMatchObject({ version: '0.22.4' });
    vi.unstubAllGlobals();
  });
});
