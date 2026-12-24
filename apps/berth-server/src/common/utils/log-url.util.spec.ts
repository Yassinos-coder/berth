import { describe, expect, it } from 'vitest';
import { LogUrlUtil } from './log-url.util';

describe('LogUrlUtil.redact', () => {
  it('hides the token in invite and reset links', () => {
    expect(LogUrlUtil.redact('/api/auth/invite/abc123')).toBe('/api/auth/invite/***');
    expect(LogUrlUtil.redact('/api/auth/reset-password/abc123?x=1')).toBe('/api/auth/reset-password/***?x=1');
  });

  it('hides secrets passed in the query', () => {
    expect(LogUrlUtil.redact('/api/github/callback?code=abc&state=def&page=2')).toBe(
      '/api/github/callback?code=***&state=***&page=2',
    );
  });

  it('leaves other paths alone', () => {
    expect(LogUrlUtil.redact('/api/services/abc')).toBe('/api/services/abc');
  });
});
