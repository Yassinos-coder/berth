import { describe, expect, it } from 'vitest';
import { RedirectUriUtil } from './redirect-uri.util';

describe('RedirectUriUtil.isAcceptableForRegistration', () => {
  it.each([
    'https://claude.ai/api/mcp/auth_callback',
    'http://127.0.0.1:33418/callback',
    'http://localhost/callback',
    'cursor://anysphere.cursor-retrieval/oauth/user-berth/callback',
    'vscode://vscode.github-authentication/did-authenticate',
  ])('accepts %s', (uri) => expect(RedirectUriUtil.isAcceptableForRegistration(uri)).toBe(true));

  it.each([
    'http://evil.example.com/cb',
    'javascript:alert(1)',
    'data:text/html,hi',
    'file:///etc/passwd',
    'https://a.example.com/cb#frag',
    'https://user:pw@a.example.com/cb',
    'not a url',
    '',
  ])('rejects %s', (uri) => expect(RedirectUriUtil.isAcceptableForRegistration(uri)).toBe(false));
});

describe('RedirectUriUtil.matches', () => {
  const registered = ['https://app.example.com/cb', 'http://127.0.0.1:1111/cb'];

  it('requires an exact match for remote hosts', () => {
    expect(RedirectUriUtil.matches(registered, 'https://app.example.com/cb')).toBe(true);
    expect(RedirectUriUtil.matches(registered, 'https://app.example.com/cb/extra')).toBe(false);
    expect(RedirectUriUtil.matches(registered, 'https://app.example.com/cb?x=1')).toBe(false);
    expect(RedirectUriUtil.matches(registered, 'https://evil.example.com/cb')).toBe(false);
  });

  it('lets a loopback client change only the port', () => {
    expect(RedirectUriUtil.matches(registered, 'http://127.0.0.1:2222/cb')).toBe(true);
    expect(RedirectUriUtil.matches(registered, 'http://127.0.0.1:2222/other')).toBe(false);
    expect(RedirectUriUtil.matches(registered, 'http://localhost:2222/cb')).toBe(false);
  });
});
