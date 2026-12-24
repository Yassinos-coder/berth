import type { Branding } from '@/services/brandingService';

// Also read by the inline script in index.html, so the tab never flashes the default name.
const STORAGE_KEY = 'berth-branding';

/** The last branding seen, painted before the request answers. */
export class BrandingCache {
  static read(): Branding | undefined {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Branding) : undefined;
    } catch {
      return undefined;
    }
  }

  static write(branding: Branding): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(branding));
    } catch {
      // Storage is full or blocked: the next load simply waits for the server.
    }
  }
}
