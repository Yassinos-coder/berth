import { describe, expect, it } from 'vitest';
import { TokenScopeUtil } from './token-scope.util';

describe('TokenScopeUtil.capRole', () => {
  it('never raises a role above the user role', () => {
    expect(TokenScopeUtil.capRole('viewer', 'full')).toBe('viewer');
    expect(TokenScopeUtil.capRole('viewer', 'deploy')).toBe('viewer');
    expect(TokenScopeUtil.capRole('deployer', 'deploy')).toBe('deployer');
  });

  it('lowers the role to the scope ceiling', () => {
    expect(TokenScopeUtil.capRole('owner', 'read')).toBe('viewer');
    expect(TokenScopeUtil.capRole('admin', 'deploy')).toBe('deployer');
  });

  it('keeps the user role for full scope', () => {
    expect(TokenScopeUtil.capRole('owner', 'full')).toBe('owner');
    expect(TokenScopeUtil.capRole('admin', 'full')).toBe('admin');
  });
});

describe('TokenScopeUtil.isScope', () => {
  it('accepts only the three presets', () => {
    expect(TokenScopeUtil.isScope('read')).toBe(true);
    expect(TokenScopeUtil.isScope('deploy')).toBe(true);
    expect(TokenScopeUtil.isScope('full')).toBe(true);
    expect(TokenScopeUtil.isScope('admin')).toBe(false);
  });
});
