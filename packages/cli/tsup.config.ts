import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/cli.ts'],
  format: ['esm'],
  target: 'node20',
  clean: true,
  banner: { js: '#!/usr/bin/env node' },
  // @berth/config is a private workspace package: bundle it so the published CLI installs on its own.
  noExternal: ['@berth/config', '@berth/mcp-core'],
});
