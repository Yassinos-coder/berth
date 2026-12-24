import { describe, expect, it } from 'vitest';
import { StatusPageValidator } from './status-page.validator';

describe('StatusPageValidator', () => {
  it('turns a title-like slug into an address', () => {
    expect(StatusPageValidator.slug('  HayatID Status! ')).toBe('hayatid-status');
  });

  it('rejects a slug with nothing usable in it', () => {
    expect(() => StatusPageValidator.slug('!!!')).toThrow('address');
  });

  it('lowercases a domain and treats an empty one as none', () => {
    expect(StatusPageValidator.domain(' Status.HayatID.ma ')).toBe('status.hayatid.ma');
    expect(StatusPageValidator.domain('  ')).toBeNull();
  });

  it('rejects a URL where a domain is expected', () => {
    expect(() => StatusPageValidator.domain('https://status.hayatid.ma/')).toThrow('domain');
  });

  it('keeps public names only for chosen services, trimmed', () => {
    expect(StatusPageValidator.serviceNames({ a: ' API ', b: '', c: 'Other' }, ['a', 'b'])).toEqual({ a: 'API' });
  });

  it('rejects a public name that is not text', () => {
    expect(() => StatusPageValidator.serviceNames({ a: 4 }, ['a'])).toThrow('public name');
  });
});
