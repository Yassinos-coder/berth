import { describe, expect, it } from 'vitest';
import { RequestHeadersValidator } from './request-headers.validator';

describe('RequestHeadersValidator', () => {
  it('accepts an origin secret header', () => {
    expect(RequestHeadersValidator.problem({ 'X-Origin-Secret': 'a'.repeat(40) })).toBeNull();
  });

  it('rejects non-objects, bad names, reserved names and control characters', () => {
    expect(RequestHeadersValidator.problem(['x'])).not.toBeNull();
    expect(RequestHeadersValidator.problem({ 'Bad Name': 'v' })).not.toBeNull();
    expect(RequestHeadersValidator.problem({ Host: 'evil.example' })).not.toBeNull();
    expect(RequestHeadersValidator.problem({ 'X-A': 'v\r\nX-B: 1' })).not.toBeNull();
    expect(RequestHeadersValidator.problem({ 'X-A': 5 })).not.toBeNull();
  });

  it('rejects more than ten headers', () => {
    const many = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`X-H${i}`, 'v']));
    expect(RequestHeadersValidator.problem(many)).not.toBeNull();
  });
});

describe('RequestHeadersValidator placeholders', () => {
  // Caddy expands {file.*} and {env.*} in header values, which would send its own files to the app.
  it.each(['{file./data/caddy/key.pem}', 'x {env.SECRET}', '{'])('rejects %j', (value) => {
    expect(RequestHeadersValidator.problem({ 'X-A': value })).not.toBeNull();
  });
});
