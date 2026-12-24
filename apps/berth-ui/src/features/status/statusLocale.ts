import { STATUS_LOCALES } from '@/features/status/locales';
import type { StatusLocale } from '@/interfaces/status';

const STORAGE_KEY = 'berth.status.lang';

export class StatusLocaleUtil {
  /** The visitor's own choice, else their browser's language, else the page's default (the first one). */
  static pick(offered: StatusLocale[], chosen: string | null, preferred: readonly string[]): StatusLocale {
    const wanted = [chosen, ...preferred.map((tag) => tag.split('-')[0].toLowerCase())];
    const match = wanted.find((code): code is StatusLocale => offered.includes(code as StatusLocale));
    return match ?? offered[0] ?? 'en';
  }

  static all(): StatusLocale[] {
    return Object.keys(STATUS_LOCALES) as StatusLocale[];
  }

  static direction(code: StatusLocale): 'ltr' | 'rtl' {
    return code === 'ar' ? 'rtl' : 'ltr';
  }

  static stored(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      // Storage can be blocked; the choice then lasts for this visit only.
      return null;
    }
  }

  static remember(code: StatusLocale): void {
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // See above.
    }
  }
}
