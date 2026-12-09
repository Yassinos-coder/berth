import type { ApiTokenScope } from '@/interfaces';

export const SCOPE_OPTIONS: { value: ApiTokenScope; label: string; hint: string }[] = [
  { value: 'read', label: 'Read-only', hint: 'View services, logs and deployments. Cannot change anything.' },
  { value: 'deploy', label: 'Deploy', hint: 'Read plus deploy, restart, and edit variables.' },
  { value: 'full', label: 'Full access', hint: 'Everything your own role can do.' },
];
