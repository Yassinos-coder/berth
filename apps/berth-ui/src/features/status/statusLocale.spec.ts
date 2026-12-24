import { describe, expect, it } from 'vitest';
import { StatusLocaleUtil } from '@/features/status/statusLocale';

describe('StatusLocaleUtil.pick', () => {
  it('keeps the choice the visitor made', () => {
    expect(StatusLocaleUtil.pick(['en', 'fr', 'ar'], 'ar', ['fr-FR'])).toBe('ar');
  });

  it('follows the browser when nothing was chosen', () => {
    expect(StatusLocaleUtil.pick(['en', 'fr'], null, ['it-IT', 'fr-CA', 'en'])).toBe('fr');
  });

  it('ignores a choice the page no longer offers', () => {
    expect(StatusLocaleUtil.pick(['en', 'fr'], 'ar', ['de'])).toBe('en');
  });

  it("falls back to the page's default", () => {
    expect(StatusLocaleUtil.pick(['ar', 'en'], null, ['de-DE'])).toBe('ar');
  });
});
