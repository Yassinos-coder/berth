import { describe, expect, it } from 'vitest';
import { ClientIpUtil } from './client-ip.util';

const UI = '172.18.0.4';
const CADDY = '172.18.0.7';
const APP = '172.18.0.9';
const proxies = { ui: [UI], edge: [CADDY] };

describe('ClientIpUtil.resolve', () => {
  it('uses the address the panel web server saw', () => {
    expect(ClientIpUtil.resolve(`::ffff:${UI}`, { 'x-real-ip': '198.51.100.7' }, proxies)).toBe('198.51.100.7');
  });

  it('ignores forwarding headers from anyone but the panel web server', () => {
    const headers = { 'x-real-ip': '198.51.100.7', 'x-forwarded-for': `203.0.113.1, ${CADDY}` };
    expect(ClientIpUtil.resolve(APP, headers, proxies)).toBe(APP);
    expect(ClientIpUtil.resolve(CADDY, headers, proxies)).toBe(CADDY);
  });

  it('goes one hop further when the request came through the panel domain', () => {
    const headers = { 'x-real-ip': CADDY, 'x-forwarded-for': `198.51.100.7, ${CADDY}` };
    expect(ClientIpUtil.resolve(UI, headers, proxies)).toBe('198.51.100.7');
  });

  it('does not let another container pose as the panel domain proxy', () => {
    const headers = { 'x-real-ip': APP, 'x-forwarded-for': `198.51.100.7, ${APP}` };
    expect(ClientIpUtil.resolve(UI, headers, proxies)).toBe(APP);
  });

  it('only reads the entry the edge proxy added, not one the visitor sent', () => {
    const headers = { 'x-real-ip': CADDY, 'x-forwarded-for': `10.9.9.9, 198.51.100.7, ${CADDY}` };
    expect(ClientIpUtil.resolve(UI, headers, proxies)).toBe('198.51.100.7');
  });

  it('falls back to the nearest proxy when a header is missing or not an address', () => {
    expect(ClientIpUtil.resolve(UI, {}, proxies)).toBe(UI);
    expect(ClientIpUtil.resolve(UI, { 'x-real-ip': 'register:everyone' }, proxies)).toBe(UI);
    expect(ClientIpUtil.resolve(UI, { 'x-real-ip': CADDY, 'x-forwarded-for': `junk, ${CADDY}` }, proxies)).toBe(CADDY);
  });

  it('trusts nothing when no proxy is configured', () => {
    expect(ClientIpUtil.resolve(UI, { 'x-real-ip': '198.51.100.7' }, { ui: [], edge: [] })).toBe(UI);
  });
});
