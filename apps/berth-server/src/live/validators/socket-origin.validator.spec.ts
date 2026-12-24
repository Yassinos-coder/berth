import { describe, expect, it } from 'vitest';
import { SocketOriginValidator } from './socket-origin.validator';
import { SocketCredentialValidator } from './socket-credential.validator';
import { ExecRequestValidator } from '../../agent-gateway/validators/exec-request.validator';

const allowed = (headers: Record<string, string>) => SocketOriginValidator.allowed(headers, 'http://localhost:3000');

describe('SocketOriginValidator', () => {
  it('accepts the address the browser used, with or without the default port', () => {
    expect(allowed({ origin: 'https://panel.example.com', host: 'panel.example.com' })).toBe(true);
    expect(allowed({ origin: 'http://10.0.0.1:3000', host: '10.0.0.1', 'x-berth-origin-host': '10.0.0.1:3000' })).toBe(true);
    expect(allowed({ origin: 'http://localhost:3000', host: 'localhost:4000' })).toBe(true);
  });

  it('refuses a deployed app on a sibling subdomain or another port', () => {
    expect(allowed({ origin: 'https://app.example.com', host: 'panel.example.com' })).toBe(false);
    expect(allowed({ origin: 'http://10.0.0.1:8080', host: '10.0.0.1', 'x-berth-origin-host': '10.0.0.1:3000' })).toBe(false);
  });

  it('refuses a missing or opaque origin', () => {
    expect(allowed({ host: 'panel.example.com' })).toBe(false);
    expect(allowed({ origin: 'null', host: 'panel.example.com' })).toBe(false);
  });
});

describe('socket upgrade input', () => {
  it('never throws on malformed cookies or paths', () => {
    expect(SocketCredentialValidator.cookie({ cookie: 'berth_session=%' })).toBe('');
    expect(ExecRequestValidator.serviceId('/api/services/%/exec')).toBeNull();
    expect(ExecRequestValidator.serviceId('//[')).toBeNull();
    expect(ExecRequestValidator.serviceId('/api/services/abc123/exec?x=1')).toBe('abc123');
  });
});
