import { describe, expect, it } from 'vitest';
import { INTERNAL_CALL_HEADER, InternalCallUtil } from './internal-call.util';

const secret = 'a-long-test-secret';
const request = (address: string, value?: string) => ({
  headers: value === undefined ? {} : { [INTERNAL_CALL_HEADER]: value },
  socket: { remoteAddress: address },
});

describe('InternalCallUtil', () => {
  it('accepts the right header from loopback', () => {
    expect(InternalCallUtil.isInternal(request('127.0.0.1', InternalCallUtil.headerValue(secret)), secret)).toBe(true);
    expect(InternalCallUtil.isInternal(request('::ffff:127.0.0.1', InternalCallUtil.headerValue(secret)), secret)).toBe(true);
  });

  it('refuses the right header from a remote address', () => {
    expect(InternalCallUtil.isInternal(request('203.0.113.9', InternalCallUtil.headerValue(secret)), secret)).toBe(false);
  });

  it('refuses a wrong or missing header', () => {
    expect(InternalCallUtil.isInternal(request('127.0.0.1', 'nope'), secret)).toBe(false);
    expect(InternalCallUtil.isInternal(request('127.0.0.1'), secret)).toBe(false);
    expect(InternalCallUtil.isInternal(request('127.0.0.1', InternalCallUtil.headerValue('other')), secret)).toBe(false);
  });
});
