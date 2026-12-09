import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

interface PackageJson {
  version?: string;
  workspaces?: unknown;
}

export class PanelVersionUtil {
  /**
   * Releases bump the workspace root package.json; the app's own package.json is not kept in step, so walk up
   * from the working directory to the root (the one that declares workspaces) instead of the nearest file.
   */
  static read(): string {
    let directory = process.cwd();
    for (;;) {
      const pkg = this.readPackage(resolve(directory, 'package.json'));
      if (pkg?.workspaces) return pkg.version ?? '0.0.0';
      const parent = dirname(directory);
      if (parent === directory) return this.readPackage(resolve(process.cwd(), 'package.json'))?.version ?? '0.0.0';
      directory = parent;
    }
  }

  private static readPackage(path: string): PackageJson | null {
    try {
      return JSON.parse(readFileSync(path, 'utf8')) as PackageJson;
    } catch {
      return null;
    }
  }
}
