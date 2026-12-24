import { EN } from '@/features/status/locales/en';
import { FR } from '@/features/status/locales/fr';
import { ES } from '@/features/status/locales/es';
import { AR } from '@/features/status/locales/ar';
import { ZH } from '@/features/status/locales/zh';
import { HI } from '@/features/status/locales/hi';
import { PT } from '@/features/status/locales/pt';
import { RU } from '@/features/status/locales/ru';
import { BN } from '@/features/status/locales/bn';
import { DE } from '@/features/status/locales/de';
import { JA } from '@/features/status/locales/ja';
import { ID } from '@/features/status/locales/id';
import type { StatusLocale, StatusStrings } from '@/interfaces/status';

/** Each language under its own name, so a visitor can find theirs. */
export const STATUS_LOCALES: Record<StatusLocale, { name: string; strings: StatusStrings }> = {
  en: { name: 'English', strings: EN },
  fr: { name: 'Français', strings: FR },
  es: { name: 'Español', strings: ES },
  ar: { name: 'العربية', strings: AR },
  zh: { name: '中文', strings: ZH },
  hi: { name: 'हिन्दी', strings: HI },
  pt: { name: 'Português', strings: PT },
  ru: { name: 'Русский', strings: RU },
  bn: { name: 'বাংলা', strings: BN },
  de: { name: 'Deutsch', strings: DE },
  ja: { name: '日本語', strings: JA },
  id: { name: 'Bahasa Indonesia', strings: ID },
};
